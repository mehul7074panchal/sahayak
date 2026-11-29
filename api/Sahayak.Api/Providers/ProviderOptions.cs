namespace Sahayak.Api.Providers;

public static class Engines
{
    public const string WebSpeech = "webspeech";   // mock speech, in the browser
    public const string Sarvam = "sarvam";         // live speech, via this API
    public const string Tesseract = "tesseract";   // mock OCR, in the browser
    public const string Azure = "azure";           // live OCR, via this API
}

/// <summary>Keys and overrides, read only by the API (never sent to the browser).</summary>
public class ProviderOptions
{
    public string? SarvamApiKey { get; init; }
    public string? AzureDiEndpoint { get; init; }
    public string? AzureDiKey { get; init; }
    public string? SpeechProvider { get; init; }   // override: webspeech | sarvam
    public string? OcrProvider { get; init; }      // override: tesseract | azure

    // Sarvam (live speech). Defaults follow Sarvam's docs (Nov 2026): STT saaras:v4, TTS bulbul:v3.
    public string SarvamBaseUrl { get; init; } = "https://api.sarvam.ai";
    public string SarvamSttModel { get; init; } = "saaras:v4";
    public string SarvamTtsModel { get; init; } = "bulbul:v3";
    public string SarvamTtsSpeaker { get; init; } = "shubh";

    public static ProviderOptions FromConfig(IConfiguration c) => new()
    {
        SarvamApiKey = c["SARVAM_API_KEY"],
        AzureDiEndpoint = c["AZURE_DI_ENDPOINT"],
        AzureDiKey = c["AZURE_DI_KEY"],
        SpeechProvider = c["SPEECH_PROVIDER"]?.Trim().ToLowerInvariant(),
        OcrProvider = c["OCR_PROVIDER"]?.Trim().ToLowerInvariant(),
        SarvamBaseUrl = OrDefault(c["SARVAM_BASE_URL"], "https://api.sarvam.ai").TrimEnd('/'),
        SarvamSttModel = OrDefault(c["SARVAM_STT_MODEL"], "saaras:v4"),
        SarvamTtsModel = OrDefault(c["SARVAM_TTS_MODEL"], "bulbul:v3"),
        SarvamTtsSpeaker = OrDefault(c["SARVAM_TTS_SPEAKER"], "shubh"),
    };

    private static string OrDefault(string? value, string fallback) =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
}

/// <summary>
/// Factory: picks the engine per type. Live only when its key is present and no override forces the mock.
/// An override that asks for live without a key still falls back to mock (H2: no key → mock).
/// </summary>
public class ProviderFactory(ProviderOptions options, IServiceProvider services)
{
    public string SpeechEngine =>
        !string.IsNullOrWhiteSpace(options.SarvamApiKey) && options.SpeechProvider != Engines.WebSpeech
            ? Engines.Sarvam : Engines.WebSpeech;

    public string OcrEngine =>
        !string.IsNullOrWhiteSpace(options.AzureDiEndpoint) && !string.IsNullOrWhiteSpace(options.AzureDiKey)
        && options.OcrProvider != Engines.Tesseract
            ? Engines.Azure : Engines.Tesseract;

    /// <summary>The live speech provider, or null in mock mode.</summary>
    public ISpeechProvider? LiveSpeech =>
        SpeechEngine == Engines.WebSpeech ? null : services.GetRequiredKeyedService<ISpeechProvider>(SpeechEngine);

    /// <summary>The live OCR provider, or null in mock mode.</summary>
    public IOcrProvider? LiveOcr =>
        OcrEngine == Engines.Tesseract ? null : services.GetRequiredKeyedService<IOcrProvider>(OcrEngine);
}
