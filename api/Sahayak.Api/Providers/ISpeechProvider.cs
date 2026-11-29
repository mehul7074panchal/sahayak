namespace Sahayak.Api.Providers;

/// <summary>One recognised turn: text, BCP-47 language, confidence (Sarvam: language probability).</summary>
public record SttResult(string Text, string Language, double Confidence);

/// <summary>Live (server-side) speech engine. Mock speech runs in the browser (Web Speech API).</summary>
public interface ISpeechProvider
{
    /// <param name="detectLanguage">true: let the engine detect the language (greeting); false: use the hint.</param>
    Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct, string? contentType = null, bool detectLanguage = true);
    Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct);
}

/// <summary>Typed failure codes the web app acts on (it falls back to browser speech for the visit).</summary>
public static class LiveErrors
{
    public const string Auth = "auth";                              // 403: key rejected
    public const string Quota = "quota";                            // 402 credits used up, or 429 after one retry
    public const string Network = "network";                        // could not reach the provider
    public const string ProviderUnavailable = "provider_unavailable"; // 5xx or timeout
    public const string BadRequest = "bad_request";                 // 400 / 422: our request was refused
}

/// <summary>A live provider call failed. <see cref="Code"/> is one of <see cref="LiveErrors"/>.</summary>
public class LiveProviderException(string code, int status, string message) : Exception(message)
{
    public string Code { get; } = code;
    /// <summary>Upstream HTTP status (0 = network / timeout).</summary>
    public int Status { get; } = status;
}
