using System.Diagnostics;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>
/// GET /diagnostics/sarvam (operator PIN): one real call each to TTS, STT (fed with the TTS audio) and the LLM.
/// Reports ok / error code and latency only; never the key, never the audio.
/// </summary>
public static class DiagnosticsEndpoints
{
    public record Check(bool Ok, string? Error, long Ms, string? Detail);
    public record SarvamReport(bool Configured, string Mode, bool Enabled, string SttModel, string TtsModel, string LlmModel, Check? Tts, Check? Stt, Check? Llm);

    public static void MapDiagnosticsEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/diagnostics/sarvam", async (ProviderFactory providers, ProviderOptions options, SarvamLlm llm, IServiceProvider services, CancellationToken ct) =>
        {
            var configured = providers.LlmAvailable;
            if (!configured) return Results.Ok(new SarvamReport(false, options.Mode, options.SarvamEnabled, options.SarvamSttModel, options.SarvamTtsModel, options.SarvamLlmModel, null, null, null));
            var speech = services.GetRequiredKeyedService<ISpeechProvider>(Engines.Sarvam);

            byte[]? audio = null;
            var tts = await Run(async () =>
            {
                audio = await speech.SynthesizeAsync("नमस्ते, मैं सहायक हूँ।", "hi-IN", ct);
                return $"{audio.Length} bytes, speaker {options.SpeakerFor("hi-IN")}";
            });
            var stt = audio is null
                ? new Check(false, "skipped (tts failed)", 0, null)
                : await Run(async () =>
                {
                    var r = await speech.TranscribeAsync(new MemoryStream(audio), "hi-IN", ct, "audio/wav", detectLanguage: true);
                    return $"heard {r.Text.Length} chars, language {r.Language}";
                });
            var llmCheck = await Run(async () =>
            {
                var intent = await llm.IntentAsync("greeting", "mujhe aadhaar mein pata badalna hai", ["address_change", "status"], ct);
                return $"intent {intent}";
            });
            return Results.Ok(new SarvamReport(true, options.Mode, true, options.SarvamSttModel, options.SarvamTtsModel, options.SarvamLlmModel, tts, stt, llmCheck));
        }).RequireOperatorPin().WithTags("Operator")
          .WithSummary("Live check of Sarvam: one real TTS, STT and LLM call (live mode; costs a few credits)")
          .Produces<SarvamReport>();
    }

    private static async Task<Check> Run(Func<Task<string>> call)
    {
        var t = Stopwatch.StartNew();
        try { return new Check(true, null, t.ElapsedMilliseconds, await call()) with { Ms = t.ElapsedMilliseconds }; }
        catch (LiveProviderException e) { return new Check(false, e.Code, t.ElapsedMilliseconds, null); }
    }
}
