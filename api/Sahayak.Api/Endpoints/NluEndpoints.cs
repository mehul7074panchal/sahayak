using System.Diagnostics;
using Sahayak.Api.Contracts;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

/// <summary>LLM helpers (live mode only). Mock mode: 503 "key not set" and the kiosk keeps its keyword NLU.</summary>
public static class NluEndpoints
{
    public static void MapNluEndpoints(this RouteGroupBuilder api)
    {
        // POST /nlu/intent — {step, text, allowed[]} → {intent} (one of allowed, or "none")
        api.MapPost("/nlu/intent", async (NluIntentRequest req, ProviderFactory providers, SarvamLlm llm, SpeechLog log, CancellationToken ct) =>
        {
            if (!providers.LlmAvailable) return LiveOnly.KeyNotSet();
            var step = req.Step?.Trim().ToLowerInvariant() ?? "";
            if (step == "otp") return Results.Problem(statusCode: 422, title: "Not used on the OTP step");
            if (string.IsNullOrWhiteSpace(req.Text) || req.Text.Length > 300) return Results.Problem(statusCode: 422, title: "text is required (max 300 characters)");
            var allowed = (req.Allowed ?? []).Where(a => !string.IsNullOrWhiteSpace(a) && a.Length <= 40).Distinct().ToList();
            if (allowed.Count is 0 or > 12) return Results.Problem(statusCode: 422, title: "allowed must have 1–12 values");

            var timer = Stopwatch.StartNew();
            return await LiveOnly.Run(log, "llm", step, timer, async () =>
            {
                var intent = await llm.IntentAsync(step, req.Text, allowed, ct);
                log.Turn("llm", step, req.Text.Length, timer.ElapsedMilliseconds, intent: intent, rawText: req.Text);
                return Results.Ok(new NluIntentView(intent));
            });
        }).WithTags("Live (Sarvam / Azure)").WithSummary("Pick one allowed intent from free text (LLM; live mode, else 503)")
          .Produces<NluIntentView>().ProducesProblem(503);
    }
}
