using Sahayak.Api.Services;

namespace Sahayak.Api.Tests;

public class AddressMatcherTests
{
    private const string English = "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210";

    [Fact]
    public void Identical_english_addresses_score_100_and_verify()
    {
        var m = AddressMatcher.Match(English, English);
        Assert.Equal(100, m.Score);
        Assert.True(m.Verified);
    }

    [Fact]
    public void Case_and_punctuation_do_not_matter()
    {
        var m = AddressMatcher.Match(English, "plot 14 shanti nagar society udhna surat gujarat - 394210.");
        Assert.Equal(100, m.Score);
    }

    [Fact]
    public void Hindi_with_devanagari_pincode_matches_ascii_pincode()
    {
        var m = AddressMatcher.Match(
            "प्लॉट 14, शांति नगर सोसाइटी, उधना, सूरत, गुजरात ३९४२१०",
            "प्लॉट 14, शांति नगर सोसाइटी, उधना, सूरत, गुजरात 394210");
        Assert.Equal(100, m.Score);
        Assert.True(m.Verified);
    }

    [Fact]
    public void Gujarati_digits_are_converted()
    {
        Assert.Equal("પ્લોટ 14 સુરત 394210", AddressMatcher.Normalize("પ્લોટ ૧૪, સુરત ૩૯૪૨૧૦"));

        var m = AddressMatcher.Match(
            "પ્લોટ ૧૪, શાંતિ નગર સોસાયટી, ઉધના, સુરત, ગુજરાત ૩૯૪૨૧૦",
            "પ્લોટ 14, શાંતિ નગર સોસાયટી, ઉધના, સુરત, ગુજરાત 394210");
        Assert.Equal(100, m.Score);
        Assert.True(m.Verified);
    }

    [Fact]
    public void Small_difference_with_same_pincode_still_verifies()
    {
        // 8 of 9 tokens shared: 60 × 8/9 + 40 = 93
        var m = AddressMatcher.Match(English, "Plot 14, Shanti Nagar, Udhna, Surat, Gujarat 394210");
        Assert.Equal(93, m.Score);
        Assert.True(m.Verified);
    }

    [Fact]
    public void Different_street_and_pincode_does_not_verify()
    {
        var m = AddressMatcher.Match(English, "22 MG Road, Navrangpura, Ahmedabad, Gujarat 380009");
        Assert.True(m.Score < AddressMatcher.VerifiedThreshold, $"score was {m.Score}");
        Assert.False(m.Verified);
    }

    [Fact]
    public void Empty_input_scores_zero()
    {
        Assert.Equal(0, AddressMatcher.Match("", null).Score);
    }
}
