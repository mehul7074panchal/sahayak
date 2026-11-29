using System.Diagnostics;
using System.Net;

namespace Sahayak.Api.Providers;

/// <summary>
/// Shared HTTP plumbing for every Sarvam call (STT, TTS, chat): the api-subscription-key header (set on the
/// named HttpClient, never logged), a per-call timeout, one retry after ~1 s on 429, and typed errors:
/// 402 → quota, 429 twice → quota, 403 → auth, 400/422 → bad_request, 5xx / timeout → provider_unavailable,
/// connection failure → network. No retry on 5xx/network: the browser fallback is faster than waiting.
/// </summary>
public class SarvamClient(IHttpClientFactory http, ILogger<SarvamClient> log)
{
    public const string HttpClientName = "sarvam";
    public static TimeSpan RateLimitRetryDelay { get; set; } = TimeSpan.FromSeconds(1);   // tests shorten it

    public async Task<(string Body, long Ms)> SendAsync(Func<HttpRequestMessage> build, string what, TimeSpan timeout, CancellationToken ct)
    {
        var client = http.CreateClient(HttpClientName);
        var total = Stopwatch.StartNew();
        for (var attempt = 1; ; attempt++)
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limit.CancelAfter(timeout);
            try
            {
                using var req = build();
                using var res = await client.SendAsync(req, limit.Token);
                var body = await res.Content.ReadAsStringAsync(limit.Token);
                if (res.IsSuccessStatusCode) return (body, total.ElapsedMilliseconds);

                var (code, upstream) = Classify(res.StatusCode, body);
                log.LogWarning("Sarvam {What} → {Status} {Upstream} (attempt {Attempt}, {Ms} ms){Reason}", what, (int)res.StatusCode, upstream, attempt, total.ElapsedMilliseconds,
                    code == LiveErrors.BadRequest ? $": {RequestProblem(body)}" : "");
                if (res.StatusCode == HttpStatusCode.TooManyRequests && attempt == 1)
                {
                    await Task.Delay(RateLimitRetryDelay, ct);
                    continue;
                }
                throw new LiveProviderException(code, (int)res.StatusCode, $"Sarvam {what} failed ({upstream})");
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                log.LogWarning("Sarvam {What} timed out after {Ms} ms", what, total.ElapsedMilliseconds);
                throw new LiveProviderException(LiveErrors.ProviderUnavailable, 0, $"Sarvam {what} timed out");
            }
            catch (HttpRequestException e)
            {
                log.LogWarning("Sarvam {What} network error: {Error}", what, e.HttpRequestError);
                throw new LiveProviderException(LiveErrors.Network, 0, $"Sarvam {what} unreachable");
            }
        }
    }

    /// <summary>
    /// For 400/422 only: Sarvam's message names the bad parameter (it describes our request, not the citizen's
    /// words). Trimmed and Aadhaar-masked anyway.
    /// </summary>
    private static string RequestProblem(string body)
    {
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(body);
            var e = doc.RootElement.TryGetProperty("error", out var err) ? err : doc.RootElement;
            var m = e.TryGetProperty("message", out var msg) ? msg.ToString() : e.ToString();
            m = Services.Privacy.MaskAadhaar(m);
            return m.Length > 200 ? m[..200] : m;
        }
        catch (System.Text.Json.JsonException) { return "(no JSON body)"; }
    }

    /// <summary>Sarvam error body: {"error": {"code", "message", "request_id"}}. Only the code is kept.</summary>
    private static (string Code, string Upstream) Classify(HttpStatusCode status, string body)
    {
        var upstream = "unknown";
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("error", out var e) && e.TryGetProperty("code", out var c)) upstream = c.GetString() ?? upstream;
        }
        catch (System.Text.Json.JsonException) { /* not JSON */ }

        var code = (int)status switch
        {
            402 => LiveErrors.Quota,
            429 => LiveErrors.Quota,
            401 or 403 => LiveErrors.Auth,
            400 or 404 or 422 => LiveErrors.BadRequest,
            _ => LiveErrors.ProviderUnavailable,
        };
        if (upstream == "insufficient_quota_error") code = LiveErrors.Quota;
        return (code, upstream);
    }
}
