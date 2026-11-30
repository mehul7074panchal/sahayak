using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Sahayak.Api.Contracts;
using Sahayak.Api.Data;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>
/// The citizen flow. Each endpoint checks the session is at the right point, updates it,
/// logs its own audit events, and saves once. Timing: the server logs step_done when a step
/// it can observe finishes; the web app may add finer step_started / step_done events.
/// </summary>
public static partial class SessionEndpoints
{
    public static void MapSessionEndpoints(this RouteGroupBuilder api)
    {
        var sessions = api.MapGroup("/sessions").WithTags("Citizen flow");

        sessions.MapPost("/", Create).WithSummary("1. Start a visit (kioskId optional, default GJ-SURAT-01)").Produces<SessionView>(201);
        sessions.MapGet("/{requestNo}", GetByRequestNo).WithSummary("Status by request number, e.g. SHY-000001 (resume screen)").Produces<SessionStatusView>();
        sessions.MapPost("/{id:guid}/language", SetLanguage).WithSummary("Change language: gu-IN | hi-IN | en-IN | mr-IN").Produces<SessionView>();
        sessions.MapPost("/{id:guid}/identity", Identity).WithSummary("2. Aadhaar QR payload (demo QR) → masked name / Aadhaar / mobile").Produces<IdentityView>();
        sessions.MapPost("/{id:guid}/otp/verify", VerifyOtp).WithSummary("3. OTP (mock: any 6 digits)").Produces<OtpView>();
        sessions.MapPost("/{id:guid}/address", Address).WithSummary("4. Address from the document (+ spoken correction) → match score").Produces<AddressView>();
        sessions.MapPost("/{id:guid}/payment", Payment).WithSummary("5. Payment: upi | cash | later, amount 50").Produces<SessionView>();
        sessions.MapPost("/{id:guid}/submit", Submit).WithSummary("6. Submit → acknowledgement slip").Produces<SlipView>();
        sessions.MapPost("/{id:guid}/events", ClientEvent).WithSummary("Kiosk audit event (e.g. slip_printed)");
        sessions.MapPatch("/{id:guid}/step", SaveStep).WithSummary("Save for later at a step (resume with the request number)");
    }

    private static async Task<IResult> Create(CreateSessionRequest? req, AppDb db, RequestNumberGenerator numbers, EventLog log, CancellationToken ct)
    {
        var kioskId = string.IsNullOrWhiteSpace(req?.KioskId) ? Seed.KioskId : req.KioskId.Trim();
        var kiosk = await db.Kiosks.AsNoTracking().FirstOrDefaultAsync(k => k.Id == kioskId, ct);
        if (kiosk is null) return Results.Problem(statusCode: 422, title: "Unknown kiosk");

        var now = DateTime.UtcNow;
        var s = new Session
        {
            Id = Guid.NewGuid(),
            RequestNo = await numbers.NextAsync(ct),
            KioskId = kiosk.Id,
            Language = kiosk.DefaultLanguage,
            Step = Step.Greeting,
            Status = SessionStatus.InProgress,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Sessions.Add(s);
        log.Add(s.Id, Step.Greeting, EventTypes.SessionStarted, new { kioskId = kiosk.Id, language = s.Language });
        log.Add(s.Id, Step.Greeting, EventTypes.StepStarted);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/sessions/{s.RequestNo}", SessionView.From(s));
    }

    private static async Task<IResult> GetByRequestNo(string requestNo, AppDb db, EventLog log, CancellationToken ct)
    {
        var no = requestNo.Trim().ToUpperInvariant();
        if (!RequestNoFormat().IsMatch(no)) return Results.Problem(statusCode: 422, title: "Request number looks like SHY-123456");

        var s = await db.Sessions.FirstOrDefaultAsync(x => x.RequestNo == no, ct);
        if (s is null) return Results.Problem(statusCode: 404, title: "Request not found");

        log.Add(s.Id, s.Step, EventTypes.SessionResumed);
        await db.SaveChangesAsync(ct);
        return Results.Ok(new SessionStatusView(
            s.Id, s.RequestNo, s.Language, s.Step, s.Status, s.Name, s.AadhaarMasked, s.MobileMasked,
            s.DocType, s.FinalAddress, s.MatchScore, s.PaidAmount, s.CreatedAt,
            StatusText.For(s.Status), StatusText.ExpectedDays));
    }

    private static async Task<IResult> SetLanguage(Guid id, LanguageRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status == SessionStatus.Cancelled) return Closed();
        if (!Languages.IsSupported(req.Language)) return Results.Problem(statusCode: 422, title: "Unsupported language", detail: "Use gu-IN, hi-IN, en-IN or mr-IN.");

        if (s.Language != req.Language)
        {
            log.Add(s.Id, s.Step, EventTypes.LanguageSwitched, new { from = s.Language, to = req.Language });
            s.Language = req.Language!;
            Touch(s);
            await db.SaveChangesAsync(ct);
        }
        return Results.Ok(SessionView.From(s));
    }

    private static async Task<IResult> Identity(Guid id, IdentityRequest req, AppDb db, MockUidaiService uidai, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status != SessionStatus.InProgress) return Closed();

        // Never echo the payload back: it contains the full (demo) uid and mobile.
        if (uidai.Lookup(req.QrPayload) is not { } who)
            return Results.Problem(statusCode: 422, title: "QR code is not a valid Sahayak demo Aadhaar (or, in live mode, a readable Aadhaar card)");

        s.Name = who.Name;
        s.AadhaarMasked = who.AadhaarMasked;
        s.MobileMasked = who.MobileMasked;
        s.Step = Step.Otp;
        Touch(s);
        log.Add(s.Id, Step.Identity, EventTypes.StepDone);
        await db.SaveChangesAsync(ct);
        return Results.Ok(new IdentityView(who.Name, who.AadhaarMasked, who.MobileMasked));
    }

    private static async Task<IResult> VerifyOtp(Guid id, OtpRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status != SessionStatus.InProgress) return Closed();
        if (s.AadhaarMasked is null) return OutOfOrder("Scan the Aadhaar QR first");

        // Mock: any 6 digits pass. The OTP value is never stored or logged.
        if (req.Otp is null || !SixDigits().IsMatch(req.Otp))
            return Results.Problem(statusCode: 422, title: "OTP must be 6 digits");

        if (s.Step < Step.Document) s.Step = Step.Document;
        Touch(s);
        log.Add(s.Id, Step.Otp, EventTypes.StepDone);
        await db.SaveChangesAsync(ct);
        return Results.Ok(new OtpView(true));
    }

    private static async Task<IResult> Address(Guid id, AddressRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status != SessionStatus.InProgress) return Closed();
        if (s.Step < Step.Document) return OutOfOrder("Verify identity and OTP first");
        if (req.DocType is null) return Results.Problem(statusCode: 422, title: "docType is required");

        var ocr = req.OcrAddress?.Trim();
        if (string.IsNullOrEmpty(ocr) || ocr.Length > 500) return Results.Problem(statusCode: 422, title: "ocrAddress is required (max 500 characters)");
        var spoken = req.SpokenCorrection?.Trim();
        if (spoken is { Length: > 500 }) return Results.Problem(statusCode: 422, title: "spokenCorrection is too long (max 500 characters)");

        string final;
        AddressMatch match;
        if (string.IsNullOrEmpty(spoken))
        {
            // The citizen accepted the address read from their own document.
            final = ocr;
            match = new AddressMatch(100, true);
        }
        else
        {
            final = spoken;
            match = AddressMatcher.Match(ocr, spoken);
            log.Add(s.Id, Step.Confirm, EventTypes.AddressCorrected, new { matchScore = match.Score });
        }
        if (!match.Verified) log.Add(s.Id, Step.Confirm, EventTypes.AddressUnverified, new { matchScore = match.Score });

        s.DocType = req.DocType;
        s.OcrAddress = ocr;
        s.FinalAddress = final;
        s.MatchScore = match.Score;
        if (s.Step < Step.Payment) s.Step = Step.Payment;
        Touch(s);
        log.Add(s.Id, Step.Confirm, EventTypes.StepDone);
        await db.SaveChangesAsync(ct);
        return Results.Ok(new AddressView(final, match.Score, match.Verified));
    }

    private static async Task<IResult> Payment(Guid id, PaymentRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status is not (SessionStatus.InProgress or SessionStatus.PaymentPending)) return Closed();
        if (s.FinalAddress is null) return OutOfOrder("Confirm the address first");
        if (s.PaidAmount >= Fees.AddressChange) return Results.Problem(statusCode: 409, title: "Fee already paid");
        if (req.Method is not { } method) return Results.Problem(statusCode: 422, title: "method must be upi, cash or later");

        var now = DateTime.UtcNow;
        switch (method)
        {
            case PaymentMethod.Later:
                if (s.Status == SessionStatus.PaymentPending) return Results.Problem(statusCode: 409, title: "Payment is already pending");
                s.Status = SessionStatus.PaymentPending;
                log.Add(s.Id, Step.Payment, EventTypes.PaymentLater);
                break;

            default: // upi or cash (mock: the amount is trusted)
                if (req.Amount < Fees.AddressChange)
                    return Results.Problem(statusCode: 422, title: $"Amount must be at least ₹{Fees.AddressChange}");
                s.PaidAmount = req.Amount;
                s.PaidAt = now;
                if (s.Status == SessionStatus.PaymentPending) s.Status = SessionStatus.InProgress; // paid on resume; submit again
                log.Add(s.Id, Step.Payment, method == PaymentMethod.Upi ? EventTypes.PaymentUpi : EventTypes.PaymentCash, new { amount = req.Amount });
                break;
        }

        s.PaymentMethod = method;
        if (s.Step < Step.Slip) s.Step = Step.Slip;
        Touch(s);
        log.Add(s.Id, Step.Payment, EventTypes.StepDone);
        await db.SaveChangesAsync(ct);
        return Results.Ok(SessionView.From(s));
    }

    private static async Task<IResult> Submit(Guid id, AppDb db, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status is not (SessionStatus.InProgress or SessionStatus.PaymentPending)) return Closed();
        if (s.AadhaarMasked is null || s.FinalAddress is null || s.PaymentMethod is null)
            return OutOfOrder("Identity, address and payment are needed before submitting");

        s.Status = s.PaymentMethod == PaymentMethod.Later && s.PaidAmount < Fees.AddressChange
            ? SessionStatus.PaymentPending
            : s.MatchScore < AddressMatcher.VerifiedThreshold
                ? SessionStatus.Unverified
                : SessionStatus.Submitted;
        s.Step = Step.Slip;
        Touch(s);
        await db.SaveChangesAsync(ct);

        return Results.Ok(new SlipView(s.RequestNo, s.Status, StatusText.For(s.Status), StatusText.ExpectedDays,
            StatusText.NextStep(s.Status), s.CreatedAt));
    }

    private static async Task<IResult> ClientEvent(Guid id, ClientEventRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (req.Step is not { } step) return Results.Problem(statusCode: 422, title: "step is required");
        if (req.EventType is null || !EventTypes.All.Contains(req.EventType))
            return Results.Problem(statusCode: 422, title: "Unknown eventType");

        // Detail is dropped on the OTP step so a transcript can never carry the OTP value.
        log.Add(s.Id, step, req.EventType, step == Step.Otp ? null : req.Detail);

        if (req.EventType == EventTypes.SessionCancelled && s.Status == SessionStatus.InProgress)
        {
            s.Status = SessionStatus.Cancelled;
            Touch(s);
        }
        if (req.EventType == EventTypes.SlipPrinted && s.Step == Step.Slip)
        {
            s.Step = Step.Done;
            Touch(s);
        }
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
    /// <summary>
    /// Updates the UpdatedAt timestamp of the session to the current UTC time. This is used to indicate that the session has been modified.
    /// </summary>
    /// <param name="s">The session to update.</param>
    /// <summary>
    /// Save for later (FR-14): remember the step the citizen stopped at, so the slip can resume there.
    /// Only steps after identity can be saved; the session stays InProgress.
    /// </summary>
    private static async Task<IResult> SaveStep(Guid id, SaveStepRequest req, AppDb db, EventLog log, CancellationToken ct)
    {
        if (await db.Sessions.FindAsync([id], ct) is not { } s) return NotFound();
        if (s.Status != SessionStatus.InProgress) return Closed();
        if (s.AadhaarMasked is null) return OutOfOrder("Identity must be done before saving for later");
        if (req.Step is not (Step.Otp or Step.Document or Step.Confirm or Step.Payment) || req.Step is not { } step)
            return Results.Problem(statusCode: 422, title: "step must be otp, document, confirm or payment");

        s.Step = step;
        Touch(s);
        log.Add(s.Id, step, EventTypes.SavedForLater, new { step = step.ToString() });
        await db.SaveChangesAsync(ct);
        return Results.Ok(SessionView.From(s));
    }

    private static void Touch(Session s) => s.UpdatedAt = DateTime.UtcNow;
    private static IResult NotFound() => Results.Problem(statusCode: 404, title: "Session not found");
    private static IResult Closed() => Results.Problem(statusCode: 409, title: "Session is closed for this action");
    private static IResult OutOfOrder(string title) => Results.Problem(statusCode: 409, title: title);

    [GeneratedRegex("^[0-9]{6}$", RegexOptions.CultureInvariant)]
    private static partial Regex SixDigits();

    [GeneratedRegex("^SHY-[0-9]{6}$", RegexOptions.CultureInvariant)]
    private static partial Regex RequestNoFormat();
}
