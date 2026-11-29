using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

public static class StatsEndpoints
{
    public static void MapStatsEndpoints(this RouteGroupBuilder api)
    {
        // GET /stats?from=2024-01-01&to=2024-01-31
        api.MapGet("/stats", async (DateTime? from, DateTime? to, StatsService stats, CancellationToken ct) =>
            Results.Ok(await stats.BuildAsync(from?.ToUniversalTime(), to?.ToUniversalTime(), ct)))
            .RequireOperatorPin().WithTags("Operator").WithSummary("Operator dashboard numbers (optional from / to dates)")
            .Produces<Contracts.StatsView>();
    }
}
