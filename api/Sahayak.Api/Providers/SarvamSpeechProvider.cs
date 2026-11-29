using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Sahayak.Api.Providers;

/// <summary>
/// Live speech via Sarvam AI (docs read 29 Nov 2026: https://docs.sarvam.ai/api-reference-docs/).
/// STT: POST /speech-to-text (multipart, model saaras:v4, language_code "unknown" = auto-detect, any common
/// codec incl. the browser's WebM/Opus). TTS: POST /text-to-speech (JSON, bulbul:v3, base64 WAV in audios[0]).
/// The key goes only in the api-subscription-key header; it is never logged or returned.
/// Each call: 8 s timeout, one retry on network errors / 5xx. Errors become <see cref="SpeechProviderException"/>.
/// </summary>
public class SarvamSpeechProvider(IHttpClientFactory http, ProviderOptions options, ILogger<SarvamSpeechProvider> log) : ISpeechProvider
{
    public const string HttpClientName = "sarvam";
    private static readonly TimeSpan AttemptTimeout = TimeSpan.FromSeconds(8);

    public async Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct, string? contentType = null)
    {
        // Buffer once so the retry can resend it (a turn is at most ~8 s of compressed audio).
        using var buffer = new MemoryStream();
        await audio.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();

        var json = await SendAsync(() =>
        {
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = MediaTypeHeaderValue.Parse(string.IsNullOrWhiteSpace(contentType) ? "audio/webm" : contentType);
            file.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = "\"file\"", FileName = $"\"{FileName(contentType)}\"" };
            var form = new MultipartFormDataContent
            {
                file,
                Field("model", options.SarvamSttModel),
                Field("mode", "transcribe"),
                // Always auto-detect: the citizen may answer in any language (live-mode language switching).
                Field("language_code", "unknown"),
            };
            return new HttpRequestMessage(HttpMethod.Post, "/speech-to-text") { Content = form };
        }, "stt", ct);

        var r = JsonSerializer.Deserialize<SttResponse>(json) ?? new SttResponse();
        var language = r.LanguageCode ?? languageHint ?? "unknown";
        return new SttResult((r.Transcript ?? "").Trim(), language, r.LanguageProbability ?? 0.9);
    }

    public async Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct)
    {
        var body = JsonSerializer.Serialize(new
        {
            text,
            language_code = language,
            model = options.SarvamTtsModel,
            speaker = options.SarvamTtsSpeaker,
            speech_sample_rate = 22050,
            output_audio_codec = "wav",
        });
        var json = await SendAsync(() => new HttpRequestMessage(HttpMethod.Post, "/text-to-speech")
        {
            Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
        }, "tts", ct);

        var r = JsonSerializer.Deserialize<TtsResponse>(json);
        var first = r?.Audios?.FirstOrDefault();
        if (string.IsNullOrEmpty(first)) throw new SpeechProviderException(502, "empty_audio", "Speech provider returned no audio", transient: true);
        return Convert.FromBase64String(first);
    }

    private async Task<string> SendAsync(Func<HttpRequestMessage> build, string what, CancellationToken ct)
    {
        var client = http.CreateClient(HttpClientName);
        for (var attempt = 1; ; attempt++)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(AttemptTimeout);
            var started = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                using var req = build();
                using var res = await client.SendAsync(req, timeout.Token);
                var text = await res.Content.ReadAsStringAsync(timeout.Token);
                log.LogInformation("Sarvam {What} → {Status} in {Ms} ms (attempt {Attempt})", what, (int)res.StatusCode, started.ElapsedMilliseconds, attempt);
                if (res.IsSuccessStatusCode) return text;

                var error = Error(res.StatusCode, text);
                if (error.Transient && attempt == 1) continue;
                throw error;
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                log.LogWarning("Sarvam {What} timed out after {Ms} ms (attempt {Attempt})", what, started.ElapsedMilliseconds, attempt);
                if (attempt == 1) continue;
                throw new SpeechProviderException(0, "timeout", "Speech provider timed out", transient: true);
            }
            catch (HttpRequestException e)
            {
                log.LogWarning("Sarvam {What} network error: {Message} (attempt {Attempt})", what, e.Message, attempt);
                if (attempt == 1) continue;
                throw new SpeechProviderException(0, "network", "Speech provider unreachable", transient: true);
            }
        }
    }

    /// <summary>Sarvam error body: {"error": {"message", "code", "request_id"}}. 403 = key problems.</summary>
    private static SpeechProviderException Error(HttpStatusCode status, string body)
    {
        string code = "unknown", message = "Speech provider error";
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("error", out var e))
            {
                code = e.TryGetProperty("code", out var c) ? c.GetString() ?? code : code;
                message = e.TryGetProperty("message", out var m) ? m.GetString() ?? message : message;
            }
        }
        catch (JsonException) { /* not JSON: keep the defaults */ }
        var s = (int)status;
        return new SpeechProviderException(s, code, message, transient: s >= 500);
    }

    /// <summary>Form field with a quoted name (RFC 7578); .NET leaves names unquoted by default.</summary>
    private static StringContent Field(string name, string value)
    {
        var c = new StringContent(value);
        c.Headers.ContentType = null;
        c.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = $"\"{name}\"" };
        return c;
    }

    private static string FileName(string? contentType) => contentType switch
    {
        { } t when t.Contains("ogg") => "audio.ogg",
        { } t when t.Contains("mp4") => "audio.m4a",
        { } t when t.Contains("wav") => "audio.wav",
        _ => "audio.webm",
    };

    private sealed class SttResponse
    {
        [JsonPropertyName("transcript")] public string? Transcript { get; set; }
        [JsonPropertyName("language_code")] public string? LanguageCode { get; set; }
        [JsonPropertyName("language_probability")] public double? LanguageProbability { get; set; }
    }

    private sealed class TtsResponse
    {
        [JsonPropertyName("audios")] public List<string>? Audios { get; set; }
    }
}
