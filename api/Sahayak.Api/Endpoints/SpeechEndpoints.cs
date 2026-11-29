using Sahayak.Api.Contracts;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>Live-only endpoints. In mock mode the browser does speech itself and these return 503.</summary>
public static class SpeechEndpoints
{
    public static void MapSpeechEndpoints(this RouteGroupBuilder api)
    {
        var speech = api.MapGroup("/speech");
        // POST /speech/stt
        speech.MapPost("/stt", async (HttpRequest request, ProviderFactory providers, CancellationToken ct) =>
        {
            if (providers.LiveSpeech is not { } provider) return LiveOnly.KeyNotSet();
            if (!request.HasFormContentType) return Results.Problem(statusCode: 400, title: "Send multipart/form-data with an 'audio' file");

            var form = await request.ReadFormAsync(ct);
            if (form.Files["audio"] is not { Length: > 0 } audio) return Results.Problem(statusCode: 400, title: "Missing 'audio' file");
            var hint = form["languageHint"].ToString();
            if (hint.Length > 0 && !Languages.IsSupported(hint)) return Results.Problem(statusCode: 422, title: "Unsupported languageHint");

            return await LiveOnly.Run(async () =>
            {
                await using var stream = audio.OpenReadStream();
                var r = await provider.TranscribeAsync(stream, hint.Length > 0 ? hint : null, ct, audio.ContentType);
                return Results.Ok(new SttView(r.Text, r.Language, r.Confidence));
            });
        });
        // POST /speech/tts
        speech.MapPost("/tts", async (TtsRequest req, ProviderFactory providers, CancellationToken ct) =>
        {
            if (providers.LiveSpeech is not { } provider) return LiveOnly.KeyNotSet();
            if (string.IsNullOrWhiteSpace(req.Text) || req.Text.Length > 1000) return Results.Problem(statusCode: 422, title: "Text is required (max 1000 characters)");
            if (!Languages.IsSupported(req.Language)) return Results.Problem(statusCode: 422, title: "Unsupported language");
            
            return await LiveOnly.Run(async () =>
                Results.File(await provider.SynthesizeAsync(req.Text, req.Language!, ct), "audio/wav"));
        });
    }
}

/// <summary>Shared 503 responses for live-only endpoints (H2).</summary>
public static class LiveOnly
{
    public static IResult KeyNotSet() => Results.Json(new ErrorView("key not set"), statusCode: 503);

    public static async Task<IResult> Run(Func<Task<IResult>> call)
    {
        try { return await call(); }
        catch (NotImplementedException) { return Results.Json(new ErrorView("live provider not implemented yet"), statusCode: 503); }
        catch (SpeechProviderException e) { return Problem(e); }
    }

    /// <summary>Upstream failure → ProblemDetails the web app can act on (it falls back to browser speech).</summary>
    private static IResult Problem(SpeechProviderException e) => e switch
    {
        { Status: 401 or 403 } => Results.Problem(statusCode: 502, title: "Speech provider rejected the API key", detail: e.Code),
        { Status: 429 } => Results.Problem(statusCode: 429, title: "Speech provider quota or rate limit reached", detail: e.Code),
        { Status: 400 or 422 } => Results.Problem(statusCode: 502, title: "Speech provider refused the request", detail: e.Message),
        _ => Results.Problem(statusCode: 503, title: "Speech provider unavailable", detail: e.Code),
    };
}
