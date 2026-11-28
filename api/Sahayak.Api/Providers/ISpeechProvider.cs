namespace Sahayak.Api.Providers;

public record SttResult(string Text, string Language, double Confidence);

/// <summary>Live (server-side) speech engine. Mock speech runs in the browser (Web Speech API).</summary>
public interface ISpeechProvider
{
    Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct);
    Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct);
}
