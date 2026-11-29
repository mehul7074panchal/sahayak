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
    /// <summary>
    /// Builds the StatsView for the given date range. If from/to are null, uses all sessions.
    /// </summary>
    /// <param name="from">The start of the date range.</param>
    /// <param name="to">The end of the date range.</param>
    /// <param name="ct">The cancellation token.</param>
    /// <returns>The generated StatsView.</returns>
    public async Task<StatsView> BuildAsync(DateTime? from, DateTime? to, CancellationToken ct)
    {
        // 1. Load all sessions in the range, excluding the demo session (which is not real data).
        var sessionsQuery = db.Sessions.Where(s => s.RequestNo != Seed.DemoRequestNo && s.RequestNo != Seed.DemoPendingRequestNo);
        // 2. Filter by date range, if provided.
        if (from is not null) sessionsQuery = sessionsQuery.Where(s => s.CreatedAt >= from);
        if (to is not null) sessionsQuery = sessionsQuery.Where(s => s.CreatedAt <= to);
        // 3. Load all events for those sessions, in one query.
        var sessions = await sessionsQuery.AsNoTracking().ToListAsync(ct);
        // 4. Load all events for those sessions, in one query.
        var ids = sessions.Select(s => s.Id).ToList();
        // 5. Group events by session, and compute the stats.
        var events = await db.SessionEvents.AsNoTracking().Where(e => ids.Contains(e.SessionId)).ToListAsync(ct);
        // 6. Group events by session for easier processing.
        var bySession = events.GroupBy(e => e.SessionId).ToDictionary(g => g.Key, g => g.OrderBy(e => e.At).ToList());
        // 7. Compute the stats.
        int completed = 0, withoutHelp = 0;
        var secondsToSlip = new List<double>();
        var stepSeconds = new Dictionary<string, List<double>>(StringComparer.Ordinal);
        // 8. For each session, compute the stats based on its events.
        foreach (var s in sessions)
        {
            var list = bySession.GetValueOrDefault(s.Id) ?? [];

            var slip = list.FirstOrDefault(e => e.EventType == EventTypes.SlipPrinted);
            if (slip is not null)
            {
                completed++;
                // "Without help": no tap fallback and no operator reset (DEVELOPMENT.md §6).
                if (!list.Any(e => e.EventType is EventTypes.TapFallback or EventTypes.OperatorReset)) withoutHelp++;
                secondsToSlip.Add((slip.At - s.CreatedAt).TotalSeconds);
            }

            foreach (var (step, seconds) in StepDurations(s, list))
            {
                if (!stepSeconds.TryGetValue(step, out var bucket)) stepSeconds[step] = bucket = [];
                bucket.Add(seconds);
            }
        }
        // 9. Helper to count events of a given type.
        int Count(string type) => events.Count(e => e.EventType == type);
        // 10. Build the StatsView.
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
    /// <param name="s">The session for which to compute step durations.</param>
    /// <param name="ordered">The events for the session, ordered by time.</param>
    /// <returns>The durations of each step in the session.</returns>
    private static IEnumerable<(string Step, double Seconds)> StepDurations(Session s, List<SessionEvent> ordered)
    {
        var boundary = s.CreatedAt;
        var started = new Dictionary<Step, DateTime>();

        foreach (var e in ordered)
        {
            // If a step_started event is logged, we use that as the start time for that step. If not, we use the previous step_done or session start as the start time.
            if (e.EventType == EventTypes.StepStarted)
            {
                started.TryAdd(e.Step, e.At);
            }
            // If a step_done event is logged, we compute the duration of that step and yield it. If there was no step_started event for that step, we use the previous step_done or session start as the start time.
            else if (e.EventType == EventTypes.StepDone)
            {
                var begin = started.Remove(e.Step, out var st) ? st : boundary;
                // We yield the step name in camelCase, and the duration in seconds (non-negative).
                yield return (JsonNamingPolicy.CamelCase.ConvertName(e.Step.ToString()), Math.Max(0, (e.At - begin).TotalSeconds));
                boundary = e.At;
            }
        }
    }
}
