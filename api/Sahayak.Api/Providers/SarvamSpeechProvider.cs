namespace Sahayak.Api.Providers;

/// <summary>Sarvam STT/TTS. Implemented in M8; check Sarvam's current API docs before writing it.</summary>
public class SarvamSpeechProvider : ISpeechProvider
{
    public Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct) =>
        throw new NotImplementedException("Sarvam STT is not implemented yet (M8).");

    public Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct) =>
        throw new NotImplementedException("Sarvam TTS is not implemented yet (M8).");
}
