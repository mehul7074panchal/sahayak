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

    public static ProviderOptions FromConfig(IConfiguration c) => new()
    {
        SarvamApiKey = c["SARVAM_API_KEY"],
        AzureDiEndpoint = c["AZURE_DI_ENDPOINT"],
        AzureDiKey = c["AZURE_DI_KEY"],
        SpeechProvider = c["SPEECH_PROVIDER"]?.Trim().ToLowerInvariant(),
        OcrProvider = c["OCR_PROVIDER"]?.Trim().ToLowerInvariant(),
    };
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
