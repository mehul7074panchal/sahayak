namespace Sahayak.Api.Providers;

/// <summary>APP_MODE: dev = everything local, no keys used; live = production, real Sarvam + Azure.</summary>
public static class Modes
{
    public const string Dev = "dev";
    public const string Live = "live";
}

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
    /// <summary>APP_MODE: only "live" uses the keys. Missing / "dev" / anything else = dev (mock engines).</summary>
    public string Mode { get; init; } = Modes.Dev;
    public bool Live => Mode == Modes.Live;
    public string? SarvamApiKey { get; init; }
    /// <summary>SARVAM_ENABLED=false: Sarvam is off (speech, LLM, diagnostics) even with a key set → mock mode.</summary>
    public bool SarvamEnabled { get; init; } = true;
    /// <summary>Live mode, key present and Sarvam switched on.</summary>
    public bool SarvamActive => Live && SarvamEnabled && !string.IsNullOrWhiteSpace(SarvamApiKey);
    /// <summary>Live mode with endpoint + key.</summary>
    public bool AzureActive => Live && !string.IsNullOrWhiteSpace(AzureDiEndpoint) && !string.IsNullOrWhiteSpace(AzureDiKey);
    public string? AzureDiEndpoint { get; init; }
    public string? AzureDiKey { get; init; }
    public string? SpeechProvider { get; init; }   // override: webspeech | sarvam
    public string? OcrProvider { get; init; }      // override: tesseract | azure

    // Sarvam (live speech + LLM). Defaults follow docs.sarvam.ai (read 29 Nov 2026).
    public string SarvamBaseUrl { get; init; } = "https://api.sarvam.ai";
    public string SarvamSttModel { get; init; } = "saaras:v4";
    /// <summary>transcribe | codemix | verbatim | translit | translate (saaras:v3/v4 only).</summary>
    public string SarvamSttMode { get; init; } = "codemix";
    public string SarvamTtsModel { get; init; } = "bulbul:v4-flash";
    /// <summary>Fallback speaker when a language has none of its own.</summary>
    public string SarvamTtsSpeaker { get; init; } = "pooja_gu_conversational";
    /// <summary>Per-language speakers (SARVAM_TTS_SPEAKER_GU / _HI / _MR / _EN).</summary>
    public IReadOnlyDictionary<string, string> SarvamTtsSpeakers { get; init; } = new Dictionary<string, string>();
    public int SarvamTtsSampleRate { get; init; } = 22050;
    public string SarvamLlmModel { get; init; } = "sarvam-105b-conversations";
    /// <summary>SAHAYAK_DEV=true: raw recognised text may appear in logs (masked, never on OTP).</summary>
    public bool DevLogging { get; init; }
    /// <summary>DEV_TOOLS_ENABLED=false: the web app ignores ?dev=1 (dev panel, fake speech, step jumps). For public demos.</summary>
    public bool DevToolsEnabled { get; init; } = true;

    /// <summary>Speaker for a language: SARVAM_TTS_SPEAKER_&lt;LANG&gt; or the fallback.</summary>
    public string SpeakerFor(string language) =>
        SarvamTtsSpeakers.TryGetValue(language[..2].ToUpperInvariant(), out var s) ? s : SarvamTtsSpeaker;

    public static ProviderOptions FromConfig(IConfiguration c) => new()
    {
        Mode = ParseMode(c["APP_MODE"]),
        SarvamApiKey = c["SARVAM_API_KEY"],
        SarvamEnabled = IsEnabled(c["SARVAM_ENABLED"]),
        AzureDiEndpoint = c["AZURE_DI_ENDPOINT"],
        AzureDiKey = c["AZURE_DI_KEY"],
        SpeechProvider = c["SPEECH_PROVIDER"]?.Trim().ToLowerInvariant(),
        OcrProvider = c["OCR_PROVIDER"]?.Trim().ToLowerInvariant(),
        SarvamBaseUrl = OrDefault(c["SARVAM_BASE_URL"], "https://api.sarvam.ai").TrimEnd('/'),
        SarvamSttModel = OrDefault(c["SARVAM_STT_MODEL"], "saaras:v4"),
        SarvamSttMode = OrDefault(c["SARVAM_STT_MODE"], "codemix"),
        SarvamTtsModel = OrDefault(c["SARVAM_TTS_MODEL"], "bulbul:v4-flash"),
        SarvamTtsSpeaker = OrDefault(c["SARVAM_TTS_SPEAKER"], "pooja_gu_conversational"),
        SarvamTtsSpeakers = new[] { "GU", "HI", "MR", "EN" }
            .Where(l => !string.IsNullOrWhiteSpace(c[$"SARVAM_TTS_SPEAKER_{l}"]))
            .ToDictionary(l => l, l => c[$"SARVAM_TTS_SPEAKER_{l}"]!.Trim()),
        SarvamTtsSampleRate = int.TryParse(c["SARVAM_TTS_SAMPLE_RATE"], out var rate) ? rate : 22050,
        SarvamLlmModel = OrDefault(c["SARVAM_LLM_MODEL"], "sarvam-105b-conversations"),
        DevLogging = string.Equals(c["SAHAYAK_DEV"], "true", StringComparison.OrdinalIgnoreCase),
        DevToolsEnabled = IsEnabled(c["DEV_TOOLS_ENABLED"]),
    };

    public static string ParseMode(string? value) =>
        string.Equals(value?.Trim(), Modes.Live, StringComparison.OrdinalIgnoreCase) ? Modes.Live : Modes.Dev;

    /// <summary>SARVAM_ENABLED: only an explicit "false" switches Sarvam off (empty / missing = on).</summary>
    public static bool IsEnabled(string? value) => !string.Equals(value?.Trim(), "false", StringComparison.OrdinalIgnoreCase);

    private static string OrDefault(string? value, string fallback) =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
}

/// <summary>
/// Factory: picks the engine per type. Live only in APP_MODE=live, with its key, and no override forcing the mock.
/// An override that asks for live without a key still falls back to mock (H2: no key → mock).
/// </summary>
public class ProviderFactory(ProviderOptions options, IServiceProvider services)
{
    public string SpeechEngine =>
        options.SarvamActive && options.SpeechProvider != Engines.WebSpeech
            ? Engines.Sarvam : Engines.WebSpeech;

    public string OcrEngine =>
        options.AzureActive && options.OcrProvider != Engines.Tesseract
            ? Engines.Azure : Engines.Tesseract;

    public string Mode => options.Mode;

    /// <summary>The LLM helper works whenever Sarvam is active (independent of the speech override).</summary>
    public bool LlmAvailable => options.SarvamActive;

    /// <summary>The live speech provider, or null in mock mode.</summary>
    public ISpeechProvider? LiveSpeech =>
        SpeechEngine == Engines.WebSpeech ? null : services.GetRequiredKeyedService<ISpeechProvider>(SpeechEngine);

    /// <summary>The live OCR provider, or null in mock mode.</summary>
    public IOcrProvider? LiveOcr =>
        OcrEngine == Engines.Tesseract ? null : services.GetRequiredKeyedService<IOcrProvider>(OcrEngine);
}
