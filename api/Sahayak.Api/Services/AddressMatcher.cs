using System.Text;
using System.Text.RegularExpressions;

namespace Sahayak.Api.Services;

public record AddressMatch(int Score, bool Verified);

/// <summary>
/// Compares the address read from the document with the one the citizen confirmed or spoke.
/// score = 60 × token-set Jaccard + 40 × (pincodes equal ? 1 : 0), verified when score ≥ 70.
/// Uses only ordinal / invariant operations: the Alpine runtime runs in globalization-invariant mode.
/// </summary>
 public static partial class AddressMatcher
{
    public const int VerifiedThreshold = 70;

    public static AddressMatch Match(string? documentAddress, string? givenAddress)
    {
        var a = Normalize(documentAddress);
        var b = Normalize(givenAddress);

        var tokensA = Tokens(a);
        var tokensB = Tokens(b);
        var union = new HashSet<string>(tokensA, StringComparer.Ordinal);
        union.UnionWith(tokensB);
        var common = new HashSet<string>(tokensA, StringComparer.Ordinal);
        common.IntersectWith(tokensB);
        double jaccard = union.Count == 0 ? 0 : (double)common.Count / union.Count;

        var pinA = Pincode(a);
        var pinB = Pincode(b);
        bool samePin = pinA is not null && string.Equals(pinA, pinB, StringComparison.Ordinal);

        int score = (int)Math.Round(60 * jaccard + (samePin ? 40 : 0), MidpointRounding.AwayFromZero);
        score = Math.Clamp(score, 0, 100);
        return new AddressMatch(score, score >= VerifiedThreshold);
    }

    /// <summary>Lower case, Indic digits → ASCII, punctuation/symbols → space, collapsed spaces.</summary>
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";

        var sb = new StringBuilder(text.Length);
        foreach (var raw in text)
        {
            var c = char.ToLowerInvariant(raw);
            if (c is >= '०' and <= '९') c = (char)('0' + (c - '०'));      // Devanagari ०-९
            else if (c is >= '૦' and <= '૯') c = (char)('0' + (c - '૦')); // Gujarati ૦-૯
            else if (char.IsPunctuation(c) || char.IsSymbol(c) || char.IsWhiteSpace(c)) c = ' ';
            sb.Append(c);
        }
        return Spaces().Replace(sb.ToString(), " ").Trim();
    }

    /// <summary>First 6-digit Indian pincode (cannot start with 0) in a normalised string.</summary>
    public static string? Pincode(string normalized)
    {
        var m = Pin().Match(normalized);
        return m.Success ? m.Value : null;
    }

    private static string[] Tokens(string normalized) =>
        normalized.Length == 0 ? [] : normalized.Split(' ', StringSplitOptions.RemoveEmptyEntries);

    [GeneratedRegex(" {2,}", RegexOptions.CultureInvariant)]
    private static partial Regex Spaces();

    [GeneratedRegex("(?<![0-9])[1-9][0-9]{5}(?![0-9])", RegexOptions.CultureInvariant)]
    private static partial Regex Pin();
}
