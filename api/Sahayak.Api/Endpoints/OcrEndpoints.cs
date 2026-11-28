using Sahayak.Api.Contracts;
using Sahayak.Api.Providers;

namespace Sahayak.Api.Endpoints;

/// <summary>Live-only OCR. In mock mode the browser runs Tesseract.js and this returns 503.</summary>
public static class OcrEndpoints
{
    public static void MapOcrEndpoints(this RouteGroupBuilder api)
    {
        // POST /ocr: read text from an image file (multipart/form-data)
        api.MapPost("/ocr", async (HttpRequest request, ProviderFactory providers, CancellationToken ct) =>
        {
            // H9: the provider is only available in live mode, not in mock mode.
            if (providers.LiveOcr is not { } provider) return LiveOnly.KeyNotSet();
            if (!request.HasFormContentType) return Results.Problem(statusCode: 400, title: "Send multipart/form-data with an 'image' file");

            var form = await request.ReadFormAsync(ct);
            if (form.Files["image"] is not { Length: > 0 } image) return Results.Problem(statusCode: 400, title: "Missing 'image' file");

            // H9: the image is streamed to the provider and never stored.
            return await LiveOnly.Run(async () =>
            {
                await using var stream = image.OpenReadStream();
                return Results.Ok(new OcrView(await provider.ReadTextAsync(stream, ct)));
            });
        });
    }
}
