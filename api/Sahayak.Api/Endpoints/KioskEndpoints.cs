using Microsoft.EntityFrameworkCore;
using Sahayak.Api.Contracts;
using Sahayak.Api.Data;
using Sahayak.Api.Services;

namespace Sahayak.Api.Endpoints;

public static class KioskEndpoints
{
    public static void MapKioskEndpoints(this RouteGroupBuilder api)
    {
        var kiosk = api.MapGroup("/kiosk");
        // GET /kiosk: return kiosk info (id, state, default language)
        kiosk.MapGet("/", async (AppDb db, CancellationToken ct) =>
        {
            var k = await db.Kiosks.AsNoTracking().FirstAsync(x => x.Id == Seed.KioskId, ct);
            return Results.Ok(new KioskView(k.Id, k.State, k.DefaultLanguage));
        });
        // PUT /kiosk: update kiosk state and default language
        kiosk.MapPut("/", async (KioskUpdateRequest req, AppDb db, CancellationToken ct) =>
        {
            var state = req.State?.Trim();
            if (string.IsNullOrEmpty(state) || state.Length > 50)
                return Results.Problem(statusCode: 422, title: "State is required (max 50 characters)");
            if (!Languages.IsSupported(req.DefaultLanguage))
                return Results.Problem(statusCode: 422, title: "Unsupported language", detail: "Use gu-IN, hi-IN, en-IN or mr-IN.");

            var k = await db.Kiosks.FirstAsync(x => x.Id == Seed.KioskId, ct);
            k.State = state;
            k.DefaultLanguage = req.DefaultLanguage!;
            await db.SaveChangesAsync(ct);
            return Results.Ok(new KioskView(k.Id, k.State, k.DefaultLanguage));
        }).AddEndpointFilter<OperatorPinFilter>();
    }
}
