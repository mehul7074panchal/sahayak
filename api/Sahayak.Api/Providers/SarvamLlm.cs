using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using Sahayak.Api.Services;

namespace Sahayak.Api.Providers;

/// <summary>Fields pulled from OCR text (all optional).</summary>
public record OcrFields(string? Name, string? Address, string? Pincode);

/// <summary>
/// Small LLM helper: POST /v1/chat/completions with sarvam-105b-conversations (reasoning always off for this
/// model). Short prompts, temperature 0.1, few tokens, JSON mode. Every answer is validated: the model can
/// only ever return an allowed intent or "none". Input text is masked (Aadhaar) before it is sent.
/// </summary>
public class SarvamLlm(SarvamClient sarvam, ProviderOptions options)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(8);
    public const string None = "none";

    /// <summary>Pick ONE of <paramref name="allowed"/> for what the citizen said, or "none".</summary>
    public async Task<string> IntentAsync(string step, string text, IReadOnlyList<string> allowed, CancellationToken ct)
    {
        var system =
            "You classify one short utterance from a citizen at a government kiosk (Gujarati, Hindi, Marathi or English, " +
            "possibly mixed). Reply ONLY with JSON {\"intent\": X} where X is exactly one of the allowed values or \"none\" " +
            "if nothing fits. Never explain.";
        var user = $"Step: {step}\nAllowed: {string.Join(", ", allowed)}\nUtterance: \"{Privacy.MaskAadhaar(text)}\"";
        var json = await ChatJsonAsync(system, user, maxTokens: 40, ct);
        var intent = json?["intent"]?.GetValue<string>()?.Trim();
        return intent is not null && allowed.Contains(intent, StringComparer.Ordinal) ? intent : None;
    }

    /// <summary>For later: name / address / pincode from OCR text of a document, as JSON.</summary>
    public async Task<OcrFields> ExtractOcrFieldsAsync(string ocrText, CancellationToken ct)
    {
        var system =
            "Extract fields from text read off an Indian utility bill or ID document. Reply ONLY with JSON " +
            "{\"name\": string|null, \"address\": string|null, \"pincode\": string|null}. The address is the postal " +
            "address of the consumer, one line, comma separated, ending with the 6-digit pincode. Use null when unsure.";
        var json = await ChatJsonAsync(system, Privacy.MaskAadhaar(ocrText.Length > 3000 ? ocrText[..3000] : ocrText), maxTokens: 200, ct);
        string? S(string k) => json?[k] is JsonValue v && v.TryGetValue<string>(out var s) && !string.IsNullOrWhiteSpace(s) ? s.Trim() : null;
        var pin = S("pincode");
        return new OcrFields(S("name"), S("address"), pin is not null && System.Text.RegularExpressions.Regex.IsMatch(pin, "^[1-9][0-9]{5}$") ? pin : null);
    }

    private async Task<JsonNode?> ChatJsonAsync(string system, string user, int maxTokens, CancellationToken ct)
    {
        var body = JsonSerializer.Serialize(new
        {
            model = options.SarvamLlmModel,
            messages = new object[] { new { role = "system", content = system }, new { role = "user", content = user } },
            temperature = 0.1,
            max_tokens = maxTokens,
            // No reasoning_effort: -conversations has reasoning always off, and the live API rejects "none"
            // (it accepts only low | medium | high, although the reference lists none).
            response_format = new { type = "json_object" },
        });
        var (raw, _) = await sarvam.SendAsync(() =>
        {
            var req = new HttpRequestMessage(HttpMethod.Post, "/v1/chat/completions")
            {
                Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
            };
            // The chat reference lists both headers; the key is already in api-subscription-key (client default).
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.SarvamApiKey);
            return req;
        }, "llm", Timeout, ct);

        var content = JsonNode.Parse(raw)?["choices"]?[0]?["message"]?["content"]?.GetValue<string>();
        return ParseJson(content);
    }

    /// <summary>Content may come wrapped in ```json fences: take the first {...} block.</summary>
    public static JsonNode? ParseJson(string? content)
    {
        if (string.IsNullOrWhiteSpace(content)) return null;
        var start = content.IndexOf('{');
        var end = content.LastIndexOf('}');
        if (start < 0 || end <= start) return null;
        try { return JsonNode.Parse(content[start..(end + 1)]); }
        catch (JsonException) { return null; }
    }
}
