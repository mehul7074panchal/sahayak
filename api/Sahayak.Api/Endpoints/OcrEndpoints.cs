using System.Diagnostics;
using Sahayak.Api.Contracts;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>Live-only OCR (Azure Document Intelligence). In mock mode the browser runs Tesseract.js and this returns 503.</summary>
public static class OcrEndpoints
{
    /// <summary>Azure's Free tier limit; the kiosk sends a ~1600 px JPEG of a few hundred KB.</summary>
    public const long MaxImageBytes = 4 * 1024 * 1024;

    public static void MapOcrEndpoints(this RouteGroupBuilder api)
    {
        // POST /ocr — multipart "image" → {text}
        api.MapPost("/ocr", async (HttpRequest request, ProviderFactory providers, SpeechLog log, CancellationToken ct) =>
        {
            if (providers.LiveOcr is not { } provider) return LiveOnly.KeyNotSet();
            if (!request.HasFormContentType) return Results.Problem(statusCode: 400, title: "Send multipart/form-data with an 'image' file");
            if (request.ContentLength > MaxImageBytes + 64 * 1024) return Results.Problem(statusCode: 413, title: "Image too large (max 4 MB)");

            // FormOptions keep uploads in memory (Program.cs): H9, the image never touches the disk.
            var form = await request.ReadFormAsync(ct);
            if (form.Files["image"] is not { Length: > 0 } image) return Results.Problem(statusCode: 400, title: "Missing 'image' file");
            if (image.Length > MaxImageBytes) return Results.Problem(statusCode: 413, title: "Image too large (max 4 MB)");

            var timer = Stopwatch.StartNew();
            return await LiveOnly.Run(log, "ocr", "document", timer, async () =>
            {
                await using var stream = image.OpenReadStream();
                var text = await provider.ReadTextAsync(stream, ct);   // streamed to Azure, then discarded
                log.Turn("ocr", "document", text.Length, timer.ElapsedMilliseconds);
                return Results.Ok(new OcrView(text));
            });
        });
    }
}
