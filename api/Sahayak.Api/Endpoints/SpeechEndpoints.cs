using System.Diagnostics;
using Sahayak.Api.Contracts;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>Live-only endpoints. In mock mode the browser does speech itself and these return 503.</summary>
public static class SpeechEndpoints
{
    private const long MaxAudioBytes = 2 * 1024 * 1024;   // a 6–10 s WebM/Opus turn is ~50–200 KB
    private static readonly string[] Steps = ["greeting", "identity", "otp", "document", "confirm", "payment", "slip", "done", "idle"];

    public static void MapSpeechEndpoints(this RouteGroupBuilder api)
    {
        var speech = api.MapGroup("/speech");

        // POST /speech/stt — multipart: audio, languageHint?, detect ("true" = auto-detect), step (for logs only)
        speech.MapPost("/stt", async (HttpRequest request, ProviderFactory providers, SpeechLog log, CancellationToken ct) =>
        {
            if (providers.LiveSpeech is not { } provider) return LiveOnly.KeyNotSet();
            if (!request.HasFormContentType) return Results.Problem(statusCode: 400, title: "Send multipart/form-data with an 'audio' file");

            var form = await request.ReadFormAsync(ct);
            if (form.Files["audio"] is not { Length: > 0 } audio) return Results.Problem(statusCode: 400, title: "Missing 'audio' file");
            if (audio.Length > MaxAudioBytes) return Results.Problem(statusCode: 413, title: "Audio too long (max ~10 s)");
            var hint = form["languageHint"].ToString();
            if (hint.Length > 0 && !Languages.IsSupported(hint)) return Results.Problem(statusCode: 422, title: "Unsupported languageHint");
            var detect = !string.Equals(form["detect"].ToString(), "false", StringComparison.OrdinalIgnoreCase);
            var step = Steps.Contains(form["step"].ToString()) ? form["step"].ToString() : null;

            var timer = Stopwatch.StartNew();
            return await LiveOnly.Run(log, "stt", step, timer, async () =>
            {
                await using var stream = audio.OpenReadStream();
                var r = await provider.TranscribeAsync(stream, hint.Length > 0 ? hint : null, ct, audio.ContentType, detect);
                log.Turn("stt", step, r.Text.Length, timer.ElapsedMilliseconds, r.Language, r.Confidence, rawText: r.Text);
                return Results.Ok(new SttView(r.Text, r.Language, r.Confidence));
            });
        }).WithTags("Live (Sarvam / Azure)").WithSummary("Speech to text with Sarvam (live mode, else 503)")
          .WithMetadata(new MultipartUpload("audio", "WAV, 16 kHz mono, max ~10 s",
              ("languageHint", "gu-IN | hi-IN | en-IN | mr-IN (optional)"), ("detect", "true = auto-detect the language (default)"),
              ("step", "kiosk step, for logs only (optional)")))
          .Produces<SttView>().ProducesProblem(503);

        // POST /speech/tts — {text, language}; voice per language (SARVAM_TTS_SPEAKER_<LANG>), cached
        speech.MapPost("/tts", async (TtsRequest req, ProviderFactory providers, SpeechLog log, CancellationToken ct) =>
        {
            if (providers.LiveSpeech is not { } provider) return LiveOnly.KeyNotSet();
            if (string.IsNullOrWhiteSpace(req.Text) || req.Text.Length > 1000) return Results.Problem(statusCode: 422, title: "Text is required (max 1000 characters)");
            if (!Languages.IsSupported(req.Language)) return Results.Problem(statusCode: 422, title: "Unsupported language");

            var timer = Stopwatch.StartNew();
            return await LiveOnly.Run(log, "tts", null, timer, async () =>
            {
                var audio = await provider.SynthesizeAsync(req.Text, req.Language!, ct);
                log.Turn("tts", null, req.Text.Length, timer.ElapsedMilliseconds, req.Language);
                return Results.File(audio, "audio/wav");
            });
        }).WithTags("Live (Sarvam / Azure)").WithSummary("Text to speech with Sarvam → WAV (live mode, else 503)")
          .Produces(200, contentType: "audio/wav").ProducesProblem(503);
    }
}

/// <summary>Shared responses for live-only endpoints (H2).</summary>
public static class LiveOnly
{
    public static IResult KeyNotSet() => Results.Json(new ErrorView("key not set"), statusCode: 503);

    /// <summary>Live OCR (Azure, finale work): not implemented yet → 503.</summary>
    public static async Task<IResult> Run(Func<Task<IResult>> call)
    {
        try { return await call(); }
        catch (NotImplementedException) { return Results.Json(new ErrorView("live provider not implemented yet"), statusCode: 503); }
        catch (LiveProviderException e) { return Problem(e); }
    }

    public static async Task<IResult> Run(SpeechLog log, string kind, string? step, Stopwatch timer, Func<Task<IResult>> call)
    {
        try { return await call(); }
        catch (LiveProviderException e)
        {
            log.Turn(kind, step, 0, timer.ElapsedMilliseconds, error: e.Code);
            return Problem(e, kind);
        }
    }

    /// <summary>Typed failure → ProblemDetails with "code" (auth | quota | network | provider_unavailable | bad_request).</summary>
    public static IResult Problem(LiveProviderException e, string? kind = null)
    {
        // Name the right service: OCR failures used to say "Speech provider".
        var who = kind switch { "ocr" => "OCR provider (Azure)", "llm" => "Language model (Sarvam)", _ => "Speech provider (Sarvam)" };
        var (status, title) = e.Code switch
        {
            LiveErrors.Auth => (502, $"{who} rejected the API key"),
            LiveErrors.Quota => (402, $"{who} credits or rate limit used up"),
            LiveErrors.Network => (503, $"{who} unreachable"),
            LiveErrors.BadRequest => (502, $"{who} refused the request"),
            _ => (503, $"{who} unavailable"),
        };
        return Results.Problem(statusCode: status, title: title, extensions: new Dictionary<string, object?> { ["code"] = e.Code });
    }
}
