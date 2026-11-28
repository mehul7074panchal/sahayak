namespace Sahayak.Api.Data;

public static class Seed
{
    public const string KioskId = "GJ-SURAT-01";

    // Printed on samples/demo-slip.png for the resume demo. Excluded from stats.
    public const string DemoRequestNo = "SHY-000001";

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

        db.SaveChanges();
    }
}

public static class Fees
{
    public const int AddressChange = 50;
}
