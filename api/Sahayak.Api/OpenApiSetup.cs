using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;
using Sahayak.Api.Services;

namespace Sahayak.Api;

/// <summary>Marks an endpoint that needs the X-Operator-Pin header (shown as a lock in Swagger).</summary>
public sealed record OperatorPinRequired;

/// <summary>Describes a multipart upload the handler reads by hand (the file field and the text fields).</summary>
public sealed record MultipartUpload(string FileField, string FileHelp, params (string Name, string Help)[] Fields);

/// <summary>
/// OpenAPI document at /api/openapi/v1.json and Swagger UI at /api/swagger (both under /api so nginx proxies them).
/// The document lists endpoints only: no keys, no config values. SWAGGER_ENABLED=false turns both off.
/// </summary>
public static class OpenApiSetup
{
    public const string PinScheme = "OperatorPin";

    /// <summary>On unless SWAGGER_ENABLED is exactly "false".</summary>
    public static bool Enabled(IConfiguration c) => !string.Equals(c["SWAGGER_ENABLED"]?.Trim(), "false", StringComparison.OrdinalIgnoreCase);

    public static IServiceCollection AddSahayakOpenApi(this IServiceCollection services) =>
        services.AddOpenApi("v1", o =>
        {
            o.OpenApiVersion = OpenApiSpecVersion.OpenApi3_1;   // Swagger UI and Postman read 3.1 best
            o.AddDocumentTransformer((doc, _, _) =>
            {
                doc.Info = new OpenApiInfo
                {
                    Title = "Sahayak API",
                    Version = "v1",
                    Description =
                        "Voice-first Aadhaar address-change kiosk. All data here is fake demo data.\n\n" +
                        "**Citizen flow:** create session → identity (QR) → OTP → address → payment → submit.\n\n" +
                        "**Modes (APP_MODE on the server):** `dev` = speech / OCR / NLU endpoints answer 503 (the browser does that work); " +
                        "`live` = they call Sarvam and Azure. `GET /api/capabilities` says which mode is running.\n\n" +
                        "**Operator endpoints** (lock icon) need the `X-Operator-Pin` header: press *Authorize* and enter the PIN (default 1234).",
                };
                doc.Servers = [];   // no fixed server: Swagger "Try it out" calls the page's own origin (works via nginx :8080 and dotnet run :5080)
                doc.Components ??= new OpenApiComponents();
                doc.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
                doc.Components.SecuritySchemes[PinScheme] = new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Header,
                    Name = OperatorPin.Header,
                    Description = "Operator PIN (OPERATOR_PIN, default 1234)",
                };
                return Task.CompletedTask;
            });

            o.AddOperationTransformer((op, ctx, _) =>
            {
                var meta = ctx.Description.ActionDescriptor.EndpointMetadata;
                if (meta.OfType<OperatorPinRequired>().Any())
                {
                    op.Security ??= [];
                    op.Security.Add(new OpenApiSecurityRequirement { [new OpenApiSecuritySchemeReference(PinScheme, ctx.Document)] = [] });
                    op.Responses ??= new OpenApiResponses();
                    op.Responses["401"] = new OpenApiResponse { Description = "Wrong or missing operator PIN" };
                }
                if (meta.OfType<MultipartUpload>().FirstOrDefault() is { } up)
                {
                    var schema = new OpenApiSchema { Type = JsonSchemaType.Object, Required = new HashSet<string> { up.FileField } };
                    schema.Properties = new Dictionary<string, IOpenApiSchema>
                    {
                        [up.FileField] = new OpenApiSchema { Type = JsonSchemaType.String, Format = "binary", Description = up.FileHelp },
                    };
                    foreach (var (name, help) in up.Fields)
                        schema.Properties[name] = new OpenApiSchema { Type = JsonSchemaType.String, Description = help };
                    op.RequestBody = new OpenApiRequestBody
                    {
                        Required = true,
                        Content = new Dictionary<string, IOpenApiMediaType> { ["multipart/form-data"] = new OpenApiMediaType { Schema = schema } },
                    };
                }
                return Task.CompletedTask;
            });
        });

    public static void MapSahayakOpenApi(this WebApplication app)
    {
        // Never cache the docs: an old copy (e.g. one with a wrong server URL) must not survive a rebuild.
        app.Use((ctx, next) =>
        {
            if (ctx.Request.Path.StartsWithSegments("/api/openapi") || ctx.Request.Path.StartsWithSegments("/api/swagger"))
                ctx.Response.Headers.CacheControl = "no-store";
            return next(ctx);
        });
        app.MapOpenApi("/api/openapi/{documentName}.json");
        app.UseSwaggerUI(o =>
        {
            o.RoutePrefix = "api/swagger";
            o.SwaggerEndpoint("/api/openapi/v1.json", "Sahayak API v1");
            o.DocumentTitle = "Sahayak API";
            o.EnableTryItOutByDefault();
            o.DisplayRequestDuration();
        });
    }

    /// <summary>Operator PIN check + the Swagger lock.</summary>
    public static RouteHandlerBuilder RequireOperatorPin(this RouteHandlerBuilder b) =>
        b.AddEndpointFilter<OperatorPinFilter>().WithMetadata(new OperatorPinRequired());
}
