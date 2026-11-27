var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

var api = app.MapGroup("/api");

// Used by the Docker healthcheck and by nginx smoke tests.
api.MapGet("/health", () => Results.Ok(new { status = "ok" }));

app.Run();
