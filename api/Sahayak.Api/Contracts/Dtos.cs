using System.Text.Json;
using Sahayak.Api.Data;

namespace Sahayak.Api.Contracts;

// ---- Requests ----
public record CreateSessionRequest(string? KioskId);
public record LanguageRequest(string? Language);
public record IdentityRequest(string? QrPayload);
public record OtpRequest(string? Otp);
public record AddressRequest(DocType? DocType, string? OcrAddress, string? SpokenCorrection);
public record PaymentRequest(PaymentMethod? Method, int Amount);
public record ClientEventRequest(Step? Step, string? EventType, JsonElement? Detail);
public record SaveStepRequest(Step? Step);
public record KioskUpdateRequest(string? State, string? DefaultLanguage);
public record TtsRequest(string? Text, string? Language);
public record NluIntentRequest(string? Step, string? Text, string[]? Allowed);

// ---- Responses ----
public record HealthView(string Status);
public record CapabilitiesView(string Speech, string Ocr, int Fee, string Mode, bool DevTools);
public record KioskView(string Id, string State, string DefaultLanguage);

public record SessionView(
    Guid Id, string RequestNo, string Language, Step Step, SessionStatus Status,
    string? Name, string? AadhaarMasked, string? MobileMasked, DocType? DocType,
    string? FinalAddress, int? MatchScore, int PaidAmount, DateTime CreatedAt)
{
    /// <summary>Convert a Session to a SessionView.</summary>
    public static SessionView From(Session s) => new(
        s.Id, s.RequestNo, s.Language, s.Step, s.Status, s.Name, s.AadhaarMasked, s.MobileMasked,
        s.DocType, s.FinalAddress, s.MatchScore, s.PaidAmount, s.CreatedAt);
}

/// <summary>GET /sessions/{requestNo}: SessionView plus status text for the resume screen.</summary>
public record SessionStatusView(
    Guid Id, string RequestNo, string Language, Step Step, SessionStatus Status,
    string? Name, string? AadhaarMasked, string? MobileMasked, DocType? DocType,
    string? FinalAddress, int? MatchScore, int PaidAmount, DateTime CreatedAt,
    string StatusText, string ExpectedDays);

public record IdentityView(string Name, string AadhaarMasked, string MobileMasked);
public record OtpView(bool Ok);
public record AddressView(string FinalAddress, int MatchScore, bool Verified);
public record SlipView(string RequestNo, SessionStatus Status, string StatusText, string ExpectedDays, string NextStep, DateTime CreatedAt);
public record SttView(string Text, string Language, double Confidence);
public record OcrView(string Text);
public record ErrorView(string Error);
public record NluIntentView(string Intent);

public record StatsView(
    int TotalSessions,
    int Completed,
    int CompletedWithoutHelp,
    double CompletionWithoutHelpPct,
    double AvgSecondsToSlip,
    IReadOnlyDictionary<string, double> AvgSecondsPerStep,
    int TapFallbacks,
    int Misheard,
    int StopSaid,
    int Unverified,
    int PaymentPending,
    IReadOnlyDictionary<string, int> Languages);
