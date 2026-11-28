using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

public static class StatsEndpoints
{
    public static void MapStatsEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/stats", async (DateTime? from, DateTime? to, StatsService stats, CancellationToken ct) =>
            Results.Ok(await stats.BuildAsync(from?.ToUniversalTime(), to?.ToUniversalTime(), ct)))
            .AddEndpointFilter<OperatorPinFilter>();
    }
}
