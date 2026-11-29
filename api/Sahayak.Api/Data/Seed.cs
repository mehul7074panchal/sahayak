namespace Sahayak.Api.Data;

public static class Seed
{
    public const string KioskId = "GJ-SURAT-01";

    // Printed on samples/demo-slip.png for the resume demo. Excluded from stats.
    public const string DemoRequestNo = "SHY-000001";

    // Printed on samples/demo-slip-pending.png: a pay-later request (fee pending) for the resume-and-pay demo.
    // Reset to "fee pending" every time the API starts, so the demo can be repeated. Excluded from stats.
    public const string DemoPendingRequestNo = "SHY-000002";

    public static readonly IReadOnlySet<string> DemoRequestNos = new HashSet<string>(StringComparer.Ordinal) { DemoRequestNo, DemoPendingRequestNo };
    private const string DemoAddress = "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210";

    public static void Run(AppDb db)
    {
        if (!db.Kiosks.Any(k => k.Id == KioskId))
            db.Kiosks.Add(new Kiosk { Id = KioskId, State = "Gujarat", DefaultLanguage = "gu-IN" });

        if (!db.Sessions.Any(s => s.RequestNo == DemoRequestNo))
        {
            var created = new DateTime(2026, 11, 25, 10, 30, 0, DateTimeKind.Utc);
            const string address = "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210";
            db.Sessions.Add(new Session
            {
                Id = Guid.Parse("00000000-0000-0000-0000-000000000001"),
                RequestNo = DemoRequestNo,
                KioskId = KioskId,
                Language = "gu-IN",
                Step = Step.Done,
                Status = SessionStatus.Submitted,
                Name = "Ramesh Kumar",
                AadhaarMasked = "XXXX XXXX 1234",
                MobileMasked = "******7890",
                DocType = DocType.ElectricityBill,
                OcrAddress = address,
                FinalAddress = address,
                MatchScore = 100,
                PaymentMethod = PaymentMethod.Cash,
                PaidAmount = Fees.AddressChange,
                PaidAt = created.AddMinutes(4),
                CreatedAt = created,
                UpdatedAt = created.AddMinutes(5),
            });
        }

        var pending = db.Sessions.FirstOrDefault(s => s.RequestNo == DemoPendingRequestNo);
        if (pending is null)
        {
            pending = new Session
            {
                Id = Guid.Parse("00000000-0000-0000-0000-000000000002"),
                RequestNo = DemoPendingRequestNo,
                KioskId = KioskId,
                Language = "gu-IN",
                Name = "Ramesh Kumar",
                AadhaarMasked = "XXXX XXXX 1234",
                MobileMasked = "******7890",
                DocType = DocType.ElectricityBill,
                OcrAddress = DemoAddress,
                FinalAddress = DemoAddress,
                MatchScore = 100,
                CreatedAt = new DateTime(2026, 11, 26, 11, 0, 0, DateTimeKind.Utc),
            };
            db.Sessions.Add(pending);
        }
        // Back to "fee pending" on every start.
        pending.Status = SessionStatus.PaymentPending;
        pending.Step = Step.Slip;
        pending.PaymentMethod = PaymentMethod.Later;
        pending.PaidAmount = 0;
        pending.PaidAt = null;
        pending.UpdatedAt = pending.CreatedAt.AddMinutes(5);

        db.SaveChanges();
    }
}

public static class Fees
{
    public const int AddressChange = 50;
}
