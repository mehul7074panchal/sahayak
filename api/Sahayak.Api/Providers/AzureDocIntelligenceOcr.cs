using System.Diagnostics;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Sahayak.Api.Providers;

/// <summary>
/// Live OCR: Azure AI Document Intelligence, prebuilt Read model, REST v4.0 (api-version 2024-11-30, docs read
/// 29 Nov 2026). POST {endpoint}/documentintelligence/documentModels/prebuilt-read:analyze with
/// {"base64Source": …} and header Ocp-Apim-Subscription-Key → 202 + Operation-Location → poll until
/// "succeeded" → text lines in reading order joined with \n.
/// REST (not the SDK): two calls, and the same timeout / retry / typed errors as the Sarvam client.
/// H9: the image lives only in memory for this call; nothing is written to disk, DB or logs.
/// </summary>
public class AzureDocIntelligenceOcr(IHttpClientFactory http, ILogger<AzureDocIntelligenceOcr> log) : IOcrProvider
{
    public const string HttpClientName = "azure-di";
    public const string ApiVersion = "2024-11-30";
    public static TimeSpan TotalTimeout { get; set; } = TimeSpan.FromSeconds(10);
    public static TimeSpan DefaultPoll { get; set; } = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan MaxPoll = TimeSpan.FromSeconds(2);

    public async Task<string> ReadTextAsync(Stream image, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await image.CopyToAsync(buffer, ct);
        var body = JsonSerializer.Serialize(new { base64Source = Convert.ToBase64String(buffer.GetBuffer(), 0, (int)buffer.Length) });

        using var total = CancellationTokenSource.CreateLinkedTokenSource(ct);
        total.CancelAfter(TotalTimeout);
        var client = http.CreateClient(HttpClientName);
        var timer = Stopwatch.StartNew();

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post,
                    $"documentintelligence/documentModels/prebuilt-read:analyze?api-version={ApiVersion}")
                {
                    Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
                };
                using var res = await client.SendAsync(req, total.Token);
                if (res.StatusCode != HttpStatusCode.Accepted)
                {
                    var error = Error(res.StatusCode, await res.Content.ReadAsStringAsync(total.Token));
                    log.LogWarning("Azure DI analyze → {Status} {Code} (attempt {Attempt}, {Ms} ms)", (int)res.StatusCode, error.Code, attempt, timer.ElapsedMilliseconds);
                    if (attempt == 1 && (res.StatusCode == HttpStatusCode.TooManyRequests || (int)res.StatusCode >= 500))
                    {
                        await Task.Delay(Wait(res), total.Token);
                        continue;
                    }
                    throw error;
                }

                var operation = res.Headers.TryGetValues("Operation-Location", out var values) ? values.First() : null;
                if (operation is null) throw new LiveProviderException(LiveErrors.ProviderUnavailable, 202, "Azure DI: no Operation-Location");
                var text = await PollAsync(client, operation, Wait(res), total.Token);
                log.LogInformation("Azure DI read → {Length} chars in {Ms} ms", text.Length, timer.ElapsedMilliseconds);
                return text;
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                log.LogWarning("Azure DI timed out after {Ms} ms", timer.ElapsedMilliseconds);
                throw new LiveProviderException(LiveErrors.ProviderUnavailable, 0, "Azure DI timed out");
            }
            catch (HttpRequestException e)
            {
                log.LogWarning("Azure DI network error: {Error} (attempt {Attempt})", e.HttpRequestError, attempt);
                if (attempt == 1) continue;
                throw new LiveProviderException(LiveErrors.Network, 0, "Azure DI unreachable");
            }
        }
    }

    /// <summary>GET the operation until succeeded / failed (Microsoft: about one poll per Retry-After, ≤ every 2 s).</summary>
    private static async Task<string> PollAsync(HttpClient client, string operation, TimeSpan first, CancellationToken ct)
    {
        var wait = first;
        while (true)
        {
            await Task.Delay(wait, ct);
            using var res = await client.GetAsync(operation, ct);
            var json = await res.Content.ReadAsStringAsync(ct);
            if (!res.IsSuccessStatusCode) throw Error(res.StatusCode, json);

            var root = JsonNode.Parse(json);
            switch (root?["status"]?.GetValue<string>()?.ToLowerInvariant())
            {
                case "succeeded":
                    return Text(root["analyzeResult"]);
                case "failed":
                    var code = root["error"]?["code"]?.GetValue<string>() ?? "failed";
                    throw new LiveProviderException(code.Contains("Invalid", StringComparison.OrdinalIgnoreCase) ? LiveErrors.BadRequest : LiveErrors.ProviderUnavailable, 200, $"Azure DI failed ({code})");
            }
            wait = Wait(res);
        }
    }

    /// <summary>Lines of every page in reading order, joined with \n; the top-level content if there are no lines.</summary>
    public static string Text(JsonNode? result)
    {
        var lines = result?["pages"]?.AsArray()
            .SelectMany(p => p?["lines"]?.AsArray() ?? [])
            .Select(l => l?["content"]?.GetValue<string>())
            .Where(l => !string.IsNullOrWhiteSpace(l))
            .ToList();
        if (lines is { Count: > 0 }) return string.Join('\n', lines!);
        return result?["content"]?.GetValue<string>() ?? "";
    }

    private static TimeSpan Wait(HttpResponseMessage res)
    {
        var after = res.Headers.RetryAfter?.Delta ?? DefaultPoll;
        return after > MaxPoll ? MaxPoll : after < TimeSpan.Zero ? DefaultPoll : after;
    }

    /// <summary>Azure error body: {"error": {"code", "message", "innererror"}}. Typed like the Sarvam errors.</summary>
    private static LiveProviderException Error(HttpStatusCode status, string body)
    {
        var upstream = "unknown";
        try { upstream = JsonNode.Parse(body)?["error"]?["code"]?.GetValue<string>() ?? upstream; }
        catch (JsonException) { /* not JSON */ }
        var code = (int)status switch
        {
            401 or 403 => LiveErrors.Auth,
            429 => LiveErrors.Quota,
            400 or 404 or 413 or 415 or 422 => LiveErrors.BadRequest,
            _ => LiveErrors.ProviderUnavailable,
        };
        return new LiveProviderException(code, (int)status, $"Azure DI {(int)status} {upstream}");
    }
}
