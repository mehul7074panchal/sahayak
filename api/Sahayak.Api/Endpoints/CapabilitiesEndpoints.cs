using Sahayak.Api.Contracts;
using Sahayak.Api.Data;
using Sahayak.Api.Providers;

namespace Sahayak.Api.Endpoints;

public static class CapabilitiesEndpoints
{
    public static void MapCapabilitiesEndpoints(this RouteGroupBuilder api)
    {
        // Drives the Angular engine factories. Says which engine is used, never a key.
        api.MapGet("/capabilities", (ProviderFactory providers, ProviderOptions options) =>
            new CapabilitiesView(providers.SpeechEngine, providers.OcrEngine, Fees.AddressChange, providers.Mode, options.DevToolsEnabled))
            .WithTags("System").WithSummary("Mode (dev | live) and engines in use; never a key");
    }
}
