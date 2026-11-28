namespace Sahayak.Api.Data;

public class Kiosk
{
    public string Id { get; set; } = "GJ-SURAT-01";
    public string State { get; set; } = "Gujarat";
    public string DefaultLanguage { get; set; } = "gu-IN";
}

public class Session
{
    public Guid Id { get; set; }
    public string RequestNo { get; set; } = "";          // SHY-482913, unique index
    public string KioskId { get; set; } = "";
    public string Language { get; set; } = "gu-IN";
    public Step Step { get; set; }
    public SessionStatus Status { get; set; }
    public string? AadhaarMasked { get; set; }            // "XXXX XXXX 1234" only
    public string? Name { get; set; }
    public string? MobileMasked { get; set; }             // "******7890"
    public DocType? DocType { get; set; }
    public string? OcrAddress { get; set; }
    public string? FinalAddress { get; set; }
    public int? MatchScore { get; set; }
    public PaymentMethod? PaymentMethod { get; set; }
    public int PaidAmount { get; set; }
    public DateTime? PaidAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class SessionEvent                                  // append-only audit log
{
    public long Id { get; set; }
    public Guid SessionId { get; set; }
    public Step Step { get; set; }
    public string EventType { get; set; } = "";           // see EventTypes
    public string? Detail { get; set; }                   // small JSON
    public DateTime At { get; set; }                      // UTC
}
