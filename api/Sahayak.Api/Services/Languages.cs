namespace Sahayak.Api.Services;

public static class Languages
{
    public static readonly IReadOnlySet<string> Supported =
        new HashSet<string>(StringComparer.Ordinal) { "gu-IN", "hi-IN", "en-IN", "mr-IN" };

    public static bool IsSupported(string? code) => code is not null && Supported.Contains(code);
}
