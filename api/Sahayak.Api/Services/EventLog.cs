using System.Text.Json;
using System.Text.RegularExpressions;
using Sahayak.Api.Data;

namespace Sahayak.Api.Services;

/// <summary>Event type strings. Keep exactly these: stats depend on them.</summary>
public static class EventTypes
{
    public const string SessionStarted = "session_started";
    public const string StepStarted = "step_started";
    public const string StepDone = "step_done";
    public const string LanguageSwitched = "language_switched";
    public const string SttHeard = "stt_heard";
    public const string SttMisheard = "stt_misheard";
    public const string SilenceTimeout = "silence_timeout";
    public const string TapFallback = "tap_fallback";
    public const string StopSaid = "stop_said";
    public const string RepeatPressed = "repeat_pressed";
    public const string QrScanned = "qr_scanned";
    public const string SampleUsed = "sample_used";
    public const string OcrDone = "ocr_done";
    public const string OcrFailed = "ocr_failed";
    public const string AddressCorrected = "address_corrected";
    public const string AddressUnverified = "address_unverified";
    public const string PaymentUpi = "payment_upi";
    public const string PaymentCash = "payment_cash";
    public const string PaymentLater = "payment_later";
    public const string SlipPrinted = "slip_printed";
    public const string SessionResumed = "session_resumed";
    public const string SessionCancelled = "session_cancelled";
    public const string OperatorReset = "operator_reset";           // an operator had to reset the kiosk for this citizen
    public const string CameraUnavailable = "camera_unavailable";   // no camera / permission denied (detail: reason)
    public const string SavedForLater = "saved_for_later";          // citizen chose "finish later" (detail: step)
    public const string ProviderFallback = "provider_fallback";     // live speech failed; browser speech took over (detail: reason)

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.Ordinal)
    {
        SessionStarted, StepStarted, StepDone, LanguageSwitched, SttHeard, SttMisheard, SilenceTimeout,
        TapFallback, StopSaid, RepeatPressed, QrScanned, SampleUsed, OcrDone, OcrFailed, AddressCorrected,
        AddressUnverified, PaymentUpi, PaymentCash, PaymentLater, SlipPrinted, SessionResumed, SessionCancelled,
        OperatorReset, CameraUnavailable, SavedForLater, ProviderFallback,
    };
}

/// <summary>Appends audit rows to the current DbContext; the caller's SaveChanges commits them.</summary>
public partial class EventLog(AppDb db)
{
    public const int MaxDetailLength = 1000;

    public void Add(Guid sessionId, Step step, string eventType, object? detail = null)
    {
        // Convert the detail to a JSON string, if it's not already one. This is a bit of a hack, but it works for our purposes.
        string? json = detail switch
        {
            null => null,
            string s => s,
            JsonElement { ValueKind: JsonValueKind.Undefined or JsonValueKind.Null } => null,
            JsonElement e => e.GetRawText(),
            _ => JsonSerializer.Serialize(detail),
        };

        db.SessionEvents.Add(new SessionEvent
        {
            SessionId = sessionId,
            Step = step,
            EventType = eventType,
            Detail = Scrub(json),
            At = DateTime.UtcNow,
        });
    }

    /// <summary>
    /// Safety net for H8: client details may carry transcripts. Long digit runs (an Aadhaar or mobile number)
    /// are masked, and the detail is capped in size.
    /// </summary>
    /// <param name="detail">The detail to scrub.</param>
    /// <returns>The scrubbed detail, or null if the input is null.</returns>
    public static string? Scrub(string? detail)
    {
        if (detail is null) return null;
        var masked = LongDigits().Replace(Privacy.MaskAadhaar(detail), "[masked]");
        return masked.Length <= MaxDetailLength ? masked : masked[..MaxDetailLength];
    }

    [GeneratedRegex("(?:[0-9][ \\-]?){9,}[0-9]", RegexOptions.CultureInvariant)] // 10+ digits, optional separators
    private static partial Regex LongDigits();
}
