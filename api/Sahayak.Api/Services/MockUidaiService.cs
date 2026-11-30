using System.Text.Json;
using System.Text.RegularExpressions;
using Sahayak.Api.Providers;

namespace Sahayak.Api.Services;

public record MockIdentity(string Name, string AadhaarMasked, string MobileMasked);

/// <summary>
/// Stand-in for UIDAI.
/// - Demo QR (t == "SAHAYAK_DEMO", always): the full demo uid and mobile exist only inside this method;
///   they are never stored, logged or returned.
/// - Live mode only (APP_MODE=live), t == "AADHAAR_CARD": the citizen's own Aadhaar QR was read in the browser,
///   which sends just the name, the last 4 digits and (if on the card) the mobile's last 4. Not verified with
///   UIDAI (the QR signature is not checked here), so it is "read from the card", not authentication.
/// </summary>
public partial class MockUidaiService(ProviderOptions options)
{
    public const string DemoMarker = "SAHAYAK_DEMO";
    public const string CardMarker = "AADHAAR_CARD";

    public MockIdentity? Lookup(string? qrPayload)
    {
        if (string.IsNullOrWhiteSpace(qrPayload) || qrPayload.Length > 2000) return null;

        try
        {
            using var doc = JsonDocument.Parse(qrPayload);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            var kind = Text(root, "t");
            if (kind == CardMarker) return options.Live ? FromCard(root) : null;
            if (kind != DemoMarker) return null;
            var name = Text(root, "name")?.Trim();
            var uid = Text(root, "uid");
            var mobile = Text(root, "mobile");

            if (string.IsNullOrEmpty(name) || name.Length > 100) return null;
            if (uid is null || !Uid().IsMatch(uid)) return null;
            if (mobile is null || !Mobile().IsMatch(mobile)) return null;

            return new MockIdentity(name, "XXXX XXXX " + uid[^4..], "******" + mobile[^4..]);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>A real card read in the browser: name, last 4 digits, optional mobile last 4. Nothing else is accepted.</summary>
    private static MockIdentity? FromCard(JsonElement root)
    {
        var name = Text(root, "name")?.Trim();
        var last4 = Text(root, "last4");
        var mobile = Text(root, "mobileLast4");
        if (string.IsNullOrEmpty(name) || name.Length > 100) return null;
        if (last4 is null || !Last4().IsMatch(last4)) return null;
        if (mobile is not null && !Last4().IsMatch(mobile)) return null;
        return new MockIdentity(name, "XXXX XXXX " + last4, "******" + (mobile ?? "XXXX"));
    }

    /// <summary>
    /// Helper to extract a string property from a JSON object, returning null if the property is missing or not a string.
    /// </summary>
    /// <param name="obj">The JSON object to extract the property from.</param>
    /// <param name="name">The name of the property to extract.</param>
    /// <returns>The value of the property, or null if it's missing or not a string.</returns>
    private static string? Text(JsonElement obj, string name) =>
        obj.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    [GeneratedRegex("^[0-9]{12}$", RegexOptions.CultureInvariant)]
    private static partial Regex Uid();

    [GeneratedRegex("^[0-9]{10}$", RegexOptions.CultureInvariant)]
    private static partial Regex Mobile();

    [GeneratedRegex("^[0-9]{4}$", RegexOptions.CultureInvariant)]
    private static partial Regex Last4();
}
