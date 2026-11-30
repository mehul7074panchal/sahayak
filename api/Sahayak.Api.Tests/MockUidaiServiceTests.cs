using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Tests;

public class MockUidaiServiceTests
{
    private static MockUidaiService Uidai(string mode) => new(new ProviderOptions { Mode = mode });
    private const string Demo = """{"t":"SAHAYAK_DEMO","name":"Ramesh Kumar","uid":"999911111234","mobile":"9999907890"}""";
    private const string Card = """{"t":"AADHAAR_CARD","name":"Asha Demo Patel","last4":"5678","mobileLast4":"4321"}""";

    [Theory]
    [InlineData(Modes.Dev)]
    [InlineData(Modes.Live)]
    public void Demo_card_works_in_both_modes(string mode)
    {
        var who = Uidai(mode).Lookup(Demo);
        Assert.Equal(new MockIdentity("Ramesh Kumar", "XXXX XXXX 1234", "******7890"), who);
    }

    [Fact]
    public void Real_card_is_refused_in_dev_mode() => Assert.Null(Uidai(Modes.Dev).Lookup(Card));

    [Fact]
    public void Real_card_in_live_mode_gives_masked_identity()
    {
        Assert.Equal(new MockIdentity("Asha Demo Patel", "XXXX XXXX 5678", "******4321"), Uidai(Modes.Live).Lookup(Card));
        Assert.Equal("******XXXX", Uidai(Modes.Live).Lookup("""{"t":"AADHAAR_CARD","name":"Asha","last4":"5678"}""")!.MobileMasked);
    }

    [Theory]
    [InlineData("""{"t":"AADHAAR_CARD","name":"Asha","last4":"999911115678"}""")]   // a full number is refused
    [InlineData("""{"t":"AADHAAR_CARD","name":"Asha","last4":"12a4"}""")]
    [InlineData("""{"t":"AADHAAR_CARD","name":"","last4":"1234"}""")]
    [InlineData("""{"t":"AADHAAR_CARD","name":"Asha","last4":"1234","mobileLast4":"9999907890"}""")]
    public void Real_card_payload_must_be_minimal(string payload) => Assert.Null(Uidai(Modes.Live).Lookup(payload));
}
