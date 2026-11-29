using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Caching.Memory;

namespace Sahayak.Api.Providers;

/// <summary>
/// Live speech via Sarvam AI (docs read 29 Nov 2026).
/// STT: POST /speech-to-text, multipart: file, model (saaras:v4), mode (codemix), language_code
/// ("unknown" = auto-detect at the greeting, else the kiosk language) → transcript, language_code,
/// language_probability. TTS: POST /text-to-speech, JSON: text, language_code, model (bulbul:v4-flash),
/// speaker (per language), speech_sample_rate, output_audio_codec=wav → base64 WAV in audios[0].
/// TTS audio is cached in memory per text + language + speaker, so repeated prompts cost nothing.
/// </summary>
public class SarvamSpeechProvider(SarvamClient sarvam, ProviderOptions options, IMemoryCache cache) : ISpeechProvider
{
    public const string HttpClientName = SarvamClient.HttpClientName;
    private static readonly TimeSpan SttTimeout = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan TtsTimeout = TimeSpan.FromSeconds(10);

    public async Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct, string? contentType = null, bool detectLanguage = true)
    {
        using var buffer = new MemoryStream();
        await audio.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        var language = detectLanguage || string.IsNullOrEmpty(languageHint) ? "unknown" : languageHint;

        var (json, _) = await sarvam.SendAsync(() =>
        {
            var file = new ByteArrayContent(bytes);
            file.Headers.ContentType = new MediaTypeHeaderValue(MediaType(contentType));
            file.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = "\"file\"", FileName = $"\"{FileName(contentType)}\"" };
            var form = new MultipartFormDataContent
            {
                file,
                Field("model", options.SarvamSttModel),
                Field("mode", options.SarvamSttMode),
                Field("language_code", language),
            };
            return new HttpRequestMessage(HttpMethod.Post, "/speech-to-text") { Content = form };
        }, "stt", SttTimeout, ct);

        var r = JsonSerializer.Deserialize<SttResponse>(json) ?? new SttResponse();
        return new SttResult((r.Transcript ?? "").Trim(), r.LanguageCode ?? languageHint ?? "unknown", r.LanguageProbability ?? 0.9);
    }

    public async Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct)
    {
        var speaker = options.SpeakerFor(language);
        var key = $"tts|{options.SarvamTtsModel}|{speaker}|{options.SarvamTtsSampleRate}|{language}|{text}";
        if (cache.TryGetValue(key, out byte[]? hit) && hit is not null) return hit;

        var body = JsonSerializer.Serialize(new
        {
            text,
            language_code = language,
            model = options.SarvamTtsModel,
            speaker,
            speech_sample_rate = options.SarvamTtsSampleRate,
            output_audio_codec = "wav",
        });
        var (json, _) = await sarvam.SendAsync(() => new HttpRequestMessage(HttpMethod.Post, "/text-to-speech")
        {
            Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
        }, "tts", TtsTimeout, ct);

        var first = JsonSerializer.Deserialize<TtsResponse>(json)?.Audios?.FirstOrDefault();
        if (string.IsNullOrEmpty(first)) throw new LiveProviderException(LiveErrors.ProviderUnavailable, 200, "Sarvam tts returned no audio");
        var audio = Convert.FromBase64String(first);
        cache.Set(key, audio, new MemoryCacheEntryOptions { Size = 1, SlidingExpiration = TimeSpan.FromHours(12) });
        return audio;
    }

    /// <summary>Form field with a quoted name (RFC 7578); .NET leaves names unquoted by default.</summary>
    private static StringContent Field(string name, string value)
    {
        var c = new StringContent(value);
        c.Headers.ContentType = null;
        c.Headers.ContentDisposition = new ContentDispositionHeaderValue("form-data") { Name = $"\"{name}\"" };
        return c;
    }

    /// <summary>
    /// Sarvam checks the file part's MIME type and rejects parameters ("audio/webm; codecs=opus" → 400),
    /// so send the bare type. The kiosk uploads 16 kHz WAV.
    /// </summary>
    public static string MediaType(string? contentType)
    {
        var bare = (contentType ?? "").Split(';')[0].Trim().ToLowerInvariant();
        return string.IsNullOrEmpty(bare) ? "audio/wav" : bare;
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
