using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.HttpLogging;
using Microsoft.EntityFrameworkCore;
using Sahayak.Api;
using Sahayak.Api.Contracts;
using Sahayak.Api.Data;
using Sahayak.Api.Endpoints;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

var builder = WebApplication.CreateBuilder(args);


builder.Services.AddProblemDetails();
builder.Services.AddSahayakOpenApi();
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

// Method, path, status and time only: never bodies (they may carry QR payloads or OTPs).
builder.Services.AddHttpLogging(o =>
{
    o.LoggingFields = HttpLoggingFields.RequestMethod | HttpLoggingFields.RequestPath |
                      HttpLoggingFields.ResponseStatusCode | HttpLoggingFields.Duration;
    o.CombineLogs = true;   // one line per request
});

builder.Services.AddDbContext<AppDb>(o =>
    o.UseSqlite(builder.Configuration.GetConnectionString("Db") ?? "Data Source=sahayak.db"));

builder.Services.AddScoped<RequestNumberGenerator>();
builder.Services.AddScoped<EventLog>();
builder.Services.AddScoped<StatsService>();
builder.Services.AddSingleton<MockUidaiService>();
builder.Services.AddSingleton<OperatorPin>();

// Strategy + Factory: live engines registered by key, picked at runtime from keys/overrides.
var providerOptions = ProviderOptions.FromConfig(builder.Configuration);
builder.Services.AddSingleton(providerOptions);
// Sarvam: base address + key header in one place. The key is never logged (HttpLogging logs method/path only;
// SarvamClient logs status + Sarvam's error code only).
builder.Services.AddHttpClient(SarvamClient.HttpClientName, c =>
{
    c.BaseAddress = new Uri(providerOptions.SarvamBaseUrl);
    c.Timeout = TimeSpan.FromSeconds(30);   // per-call limits (STT 10 s, TTS 10 s, LLM 8 s) are in the providers
    if (!string.IsNullOrWhiteSpace(providerOptions.SarvamApiKey))
        c.DefaultRequestHeaders.Add("api-subscription-key", providerOptions.SarvamApiKey);
});
// Azure Document Intelligence (live OCR): endpoint + key header in one place; the key is never logged.
builder.Services.AddHttpClient(AzureDocIntelligenceOcr.HttpClientName, c =>
{
    if (Uri.TryCreate((providerOptions.AzureDiEndpoint ?? "").TrimEnd('/') + "/", UriKind.Absolute, out var endpoint))
        c.BaseAddress = endpoint;
    c.Timeout = TimeSpan.FromSeconds(20);   // the provider's own total limit is 10 s
    if (!string.IsNullOrWhiteSpace(providerOptions.AzureDiKey))
        c.DefaultRequestHeaders.Add("Ocp-Apim-Subscription-Key", providerOptions.AzureDiKey);
});
// H9: keep multipart uploads (document photos, audio) in memory; never spill them to a temp file on disk.
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(o =>
{
    o.MemoryBufferThreshold = 5 * 1024 * 1024;
    o.MultipartBodyLengthLimit = 5 * 1024 * 1024;
});
builder.Services.AddMemoryCache(o => o.SizeLimit = 300);   // TTS audio of fixed prompts (1 unit per clip)
builder.Services.AddSingleton<SarvamClient>();
builder.Services.AddSingleton<SarvamLlm>();
builder.Services.AddSingleton<SpeechLog>();
builder.Services.AddKeyedSingleton<ISpeechProvider, SarvamSpeechProvider>(Engines.Sarvam);
builder.Services.AddKeyedSingleton<IOcrProvider, AzureDocIntelligenceOcr>(Engines.Azure);
builder.Services.AddSingleton<ProviderFactory>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDb>();
    db.Database.EnsureCreated();
    Seed.Run(db);
}

// One line at startup: which mode and engines. Says whether a key is set, never the key itself.
{
    var engines = app.Services.GetRequiredService<ProviderFactory>();
    app.Logger.LogInformation("APP_MODE={Mode}: speech {Speech}, ocr {Ocr}", providerOptions.Mode, engines.SpeechEngine, engines.OcrEngine);
    if (providerOptions.Live)
    {
        if (string.IsNullOrWhiteSpace(providerOptions.SarvamApiKey))
            app.Logger.LogWarning("Live mode but SARVAM_API_KEY is empty: speech stays on browser speech");
        else if (!providerOptions.SarvamEnabled)
            app.Logger.LogWarning("Live mode but SARVAM_ENABLED=false: speech stays on browser speech");
        if (!providerOptions.AzureActive)
            app.Logger.LogWarning("Live mode but AZURE_DI_ENDPOINT / AZURE_DI_KEY is empty: OCR stays on Tesseract");
    }
}

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseHttpLogging();

if (OpenApiSetup.Enabled(app.Configuration)) app.MapSahayakOpenApi();   // /api/swagger

var api = app.MapGroup("/api");

// Used by the Docker healthcheck and by nginx smoke tests.
api.MapGet("/health", () => Results.Ok(new HealthView("ok")))
    .WithTags("System").WithSummary("Health check (Docker healthcheck)");
api.MapCapabilitiesEndpoints();
api.MapKioskEndpoints();
api.MapSessionEndpoints();
api.MapStatsEndpoints();
api.MapSpeechEndpoints();
api.MapOcrEndpoints();
api.MapNluEndpoints();
api.MapDiagnosticsEndpoints();

app.Run();
