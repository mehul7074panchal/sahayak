using System.Text.RegularExpressions;

namespace Sahayak.Api.Services;

/// <summary>Masking for anything that may hold an Aadhaar number (H8): logs, events, LLM input.</summary>
public static partial class Privacy
{
    /// <summary>
    /// 12-digit Aadhaar numbers, also spaced or dashed ("1234 5678 9012", "1234-5678-9012"), Devanagari and
    /// Gujarati digits included → "XXXX XXXX 9012" (last 4 kept, as on the slip).
    /// </summary>
    public static string MaskAadhaar(string text)
    {
        if (string.IsNullOrEmpty(text)) return text;
        var ascii = AsciiDigits(text);
        return Aadhaar().Replace(ascii, m => "XXXX XXXX " + m.Groups[3].Value);
    }

    private static string AsciiDigits(string s)
    {
        var chars = s.ToCharArray();
        for (var i = 0; i < chars.Length; i++)
        {
            var c = chars[i];
            if (c is >= '०' and <= '९') chars[i] = (char)('0' + (c - '०'));
            else if (c is >= '૦' and <= '૯') chars[i] = (char)('0' + (c - '૦'));
        }
        return new string(chars);
    }

    [GeneratedRegex("(?<![0-9])([0-9]{4})[ \\-]?([0-9]{4})[ \\-]?([0-9]{4})(?![0-9])", RegexOptions.CultureInvariant)]
    private static partial Regex Aadhaar();
}

/// <summary>
/// One log line per live speech/LLM turn: step, intent, confidence, text length, latency, error code.
/// Raw text only with SAHAYAK_DEV=true, masked, and never on the OTP step.
/// </summary>
public class SpeechLog(ILogger<SpeechLog> log, Providers.ProviderOptions options)
{
    public void Turn(string kind, string? step, int textLength, long ms, string? language = null,
        double? confidence = null, string? intent = null, string? error = null, string? rawText = null)
    {
        var raw = options.DevLogging && rawText is not null && !string.Equals(step, "otp", StringComparison.OrdinalIgnoreCase)
            ? Privacy.MaskAadhaar(rawText) : null;
        log.LogInformation(
            "live {Kind} step={Step} lang={Language} intent={Intent} confidence={Confidence} length={Length} ms={Ms} error={Error}{Raw}",
            kind, step ?? "-", language ?? "-", intent ?? "-", confidence?.ToString("0.00") ?? "-", textLength, ms, error ?? "-",
            raw is null ? "" : $" text=\"{raw}\"");
    }
}
