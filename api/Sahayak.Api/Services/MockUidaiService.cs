using System.Text.Json;
using System.Text.RegularExpressions;

namespace Sahayak.Api.Services;

public record MockIdentity(string Name, string AadhaarMasked, string MobileMasked);

/// <summary>
/// Stand-in for UIDAI. Accepts only the demo QR (t == "SAHAYAK_DEMO"); real Aadhaar secure QR is out of scope.
/// The full uid and mobile exist only inside this method: they are never stored, logged or returned.
/// </summary>
public partial class MockUidaiService
{
    public const string DemoMarker = "SAHAYAK_DEMO";

    public MockIdentity? Lookup(string? qrPayload)
    {
        if (string.IsNullOrWhiteSpace(qrPayload) || qrPayload.Length > 2000) return null;

        try
        {
            using var doc = JsonDocument.Parse(qrPayload);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            if (Text(root, "t") != DemoMarker) return null;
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
}
