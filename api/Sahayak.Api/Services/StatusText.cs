using Sahayak.Api.Data;

namespace Sahayak.Api.Services;

/// <summary>Hindi texts shown and spoken on the slip / resume screens.</summary>
public static class StatusText
{
    public const string ExpectedDays = "7–10";

    public static string For(SessionStatus status) => status switch
    {
        SessionStatus.Submitted => "अनुरोध जमा हो गया है। 7–10 दिन में आधार में नया पता आ जाएगा।",
        SessionStatus.Unverified => "अनुरोध जमा हुआ, पर पता जाँच के लिए भेजा गया है।",
        SessionStatus.PaymentPending => $"अनुरोध रुका है: ₹{Fees.AddressChange} फीस बाकी है।",
        SessionStatus.Cancelled => "अनुरोध रद्द कर दिया गया।",
        _ => "अनुरोध अभी पूरा नहीं हुआ है।",
    };

    public static string NextStep(SessionStatus status) => status switch
    {
        SessionStatus.Submitted => "SMS का इंतज़ार कीजिए। यह पर्ची संभाल कर रखिए।",
        SessionStatus.Unverified => "पते का असली कागज़ लेकर नज़दीकी आधार केंद्र जाइए।",
        SessionStatus.PaymentPending => $"यह पर्ची किसी भी सहायक मशीन पर दिखाकर ₹{Fees.AddressChange} दीजिए।",
        _ => "मदद के लिए ऑपरेटर से बात कीजिए।",
    };
}
