using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Sahayak.Api.Data;

namespace Sahayak.Api.Services;

public class RequestNumberGenerator(AppDb db)
{
    private const int MaxAttempts = 20;

    /// <summary>"SHY-" + 6 random digits, retried until unused.</summary>
    public async Task<string> NextAsync(CancellationToken ct)
    {
        for (int i = 0; i < MaxAttempts; i++)
        {
            var candidate = "SHY-" + RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
            if (Seed.DemoRequestNos.Contains(candidate)) continue;
            if (!await db.Sessions.AnyAsync(s => s.RequestNo == candidate, ct)) return candidate;
        }
        throw new InvalidOperationException("Could not generate a free request number.");
    }
}
