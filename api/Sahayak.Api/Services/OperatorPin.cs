using System.Security.Cryptography;
using System.Text;

namespace Sahayak.Api.Services;

/// <summary>Checks the X-Operator-Pin header against OPERATOR_PIN (default 1234).</summary>
public class OperatorPin(IConfiguration config)
{
    public const string Header = "X-Operator-Pin";

    /// <summary>Returns the expected operator PIN from config, or 1234 if not set.</summary>
    private string Expected => string.IsNullOrEmpty(config["OPERATOR_PIN"]) ? "1234" : config["OPERATOR_PIN"]!;

    /// <summary>Checks if the operator PIN in the request is valid.</summary>
    public bool IsValid(HttpRequest request)
    {
        var given = request.Headers[Header].ToString();
        // Use fixed-time comparison to avoid timing attacks.
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(Expected));
    }
}

/// <summary>Endpoint filter: 401 unless the operator PIN header is correct.</summary>
public class OperatorPinFilter(OperatorPin pin) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next) =>
        pin.IsValid(context.HttpContext.Request)
            ? await next(context)
            : Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Wrong or missing operator PIN");
}
