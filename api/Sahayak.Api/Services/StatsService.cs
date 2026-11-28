using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Sahayak.Api.Contracts;
using Sahayak.Api.Data;

namespace Sahayak.Api.Services;

/// <summary>
/// Aggregates Sessions + SessionEvents into the operator Insights numbers.
/// Data is small (one kiosk), so it loads the range and aggregates in memory: easy to read, easy to check.
/// </summary>
public class StatsService(AppDb db)
{
    public async Task<StatsView> BuildAsync(DateTime? from, DateTime? to, CancellationToken ct)
    {
        var sessionsQuery = db.Sessions.Where(s => s.RequestNo != Seed.DemoRequestNo);
        if (from is not null) sessionsQuery = sessionsQuery.Where(s => s.CreatedAt >= from);
        if (to is not null) sessionsQuery = sessionsQuery.Where(s => s.CreatedAt <= to);
        var sessions = await sessionsQuery.AsNoTracking().ToListAsync(ct);

        var ids = sessions.Select(s => s.Id).ToList();
        var events = await db.SessionEvents.AsNoTracking().Where(e => ids.Contains(e.SessionId)).ToListAsync(ct);
        var bySession = events.GroupBy(e => e.SessionId).ToDictionary(g => g.Key, g => g.OrderBy(e => e.At).ToList());

        int completed = 0, withoutHelp = 0;
        var secondsToSlip = new List<double>();
        var stepSeconds = new Dictionary<string, List<double>>(StringComparer.Ordinal);

        foreach (var s in sessions)
        {
            var list = bySession.GetValueOrDefault(s.Id) ?? [];

            var slip = list.FirstOrDefault(e => e.EventType == EventTypes.SlipPrinted);
            if (slip is not null)
            {
                completed++;
                if (!list.Any(e => e.EventType == EventTypes.TapFallback)) withoutHelp++;
                secondsToSlip.Add((slip.At - s.CreatedAt).TotalSeconds);
            }

            foreach (var (step, seconds) in StepDurations(s, list))
            {
                if (!stepSeconds.TryGetValue(step, out var bucket)) stepSeconds[step] = bucket = [];
                bucket.Add(seconds);
            }
        }

        int Count(string type) => events.Count(e => e.EventType == type);

        return new StatsView(
            TotalSessions: sessions.Count,
            Completed: completed,
            CompletedWithoutHelp: withoutHelp,
            CompletionWithoutHelpPct: sessions.Count == 0 ? 0 : Math.Round(100.0 * withoutHelp / sessions.Count, 1),
            AvgSecondsToSlip: secondsToSlip.Count == 0 ? 0 : Math.Round(secondsToSlip.Average(), 1),
            AvgSecondsPerStep: stepSeconds.ToDictionary(kv => kv.Key, kv => Math.Round(kv.Value.Average(), 1)),
            TapFallbacks: Count(EventTypes.TapFallback),
            Misheard: Count(EventTypes.SttMisheard),
            StopSaid: Count(EventTypes.StopSaid),
            Unverified: sessions.Count(s => s.Status == SessionStatus.Unverified),
            PaymentPending: sessions.Count(s => s.Status == SessionStatus.PaymentPending),
            Languages: sessions.GroupBy(s => s.Language).ToDictionary(g => g.Key, g => g.Count()));
    }

    /// <summary>
    /// A step lasts from its step_started event (or, if none, the previous step_done / session start)
    /// to its step_done event. The server logs step_done at each transition; the web app may add
    /// step_started / step_done events for finer timings.
    /// </summary>
    private static IEnumerable<(string Step, double Seconds)> StepDurations(Session s, List<SessionEvent> ordered)
    {
        var boundary = s.CreatedAt;
        var started = new Dictionary<Step, DateTime>();

        foreach (var e in ordered)
        {
            if (e.EventType == EventTypes.StepStarted)
            {
                started.TryAdd(e.Step, e.At);
            }
            else if (e.EventType == EventTypes.StepDone)
            {
                var begin = started.Remove(e.Step, out var st) ? st : boundary;
                yield return (JsonNamingPolicy.CamelCase.ConvertName(e.Step.ToString()), Math.Max(0, (e.At - begin).TotalSeconds));
                boundary = e.At;
            }
        }
    }
}
