namespace Sahayak.Api.Providers;

public record SttResult(string Text, string Language, double Confidence);

/// <summary>Live (server-side) speech engine. Mock speech runs in the browser (Web Speech API).</summary>
public interface ISpeechProvider
{
    Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct, string? contentType = null);
    Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct);
}

/// <summary>A live provider call failed. <see cref="Transient"/> = worth a retry / a client-side fallback.</summary>
public class SpeechProviderException(int status, string code, string message, bool transient) : Exception(message)
{
    /// <summary>Upstream HTTP status (0 = network / timeout).</summary>
    public int Status { get; } = status;
    /// <summary>Upstream error code (e.g. invalid_api_key_error, insufficient_quota_error, timeout).</summary>
    public string Code { get; } = code;
    public bool Transient { get; } = transient;
}
