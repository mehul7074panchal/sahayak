using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.HttpLogging;
using Microsoft.EntityFrameworkCore;
using Sahayak.Api.Data;
using Sahayak.Api.Endpoints;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

var builder = WebApplication.CreateBuilder(args);


builder.Services.AddProblemDetails();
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
builder.Services.AddSingleton(ProviderOptions.FromConfig(builder.Configuration));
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

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseHttpLogging();

var api = app.MapGroup("/api");

// Used by the Docker healthcheck and by nginx smoke tests.
api.MapGet("/health", () => Results.Ok(new { status = "ok" }));
api.MapCapabilitiesEndpoints();
api.MapKioskEndpoints();
api.MapSessionEndpoints();
api.MapStatsEndpoints();
api.MapSpeechEndpoints();
api.MapOcrEndpoints();

app.Run();
