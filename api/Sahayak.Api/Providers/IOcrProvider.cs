namespace Sahayak.Api.Providers;

/// <summary>Live (server-side) OCR engine. Mock OCR runs in the browser (Tesseract.js).</summary>
public interface IOcrProvider
{
    Task<string> ReadTextAsync(Stream image, CancellationToken ct);
}
