using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Sahayak.Api.Data;

public class AppDb(DbContextOptions<AppDb> options) : DbContext(options)
{
    public DbSet<Kiosk> Kiosks => Set<Kiosk>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<SessionEvent> SessionEvents => Set<SessionEvent>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Session>().HasIndex(s => s.RequestNo).IsUnique();
        b.Entity<SessionEvent>().HasIndex(e => new { e.SessionId, e.At });
    }

    /// <summary>Configure EF Core conventions for this DbContext.</summary>
     protected override void ConfigureConventions(ModelConfigurationBuilder c)
    {
        // Enums as readable text, so `select * from Sessions` is easy to check by eye.
        c.Properties<Step>().HaveConversion<string>();
        c.Properties<SessionStatus>().HaveConversion<string>();
        c.Properties<DocType>().HaveConversion<string>();
        c.Properties<PaymentMethod>().HaveConversion<string>();

        // SQLite forgets DateTimeKind; everything we store is UTC, so mark it UTC on read.
        c.Properties<DateTime>().HaveConversion<UtcConverter>();
    }
    /// <summary>Convert a DateTime to UTC on read.</summary>
    private sealed class UtcConverter() : ValueConverter<DateTime, DateTime>(
        v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
}
