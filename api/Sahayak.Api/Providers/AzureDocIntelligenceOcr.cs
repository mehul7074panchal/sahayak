namespace Sahayak.Api.Providers;

/// <summary>Azure Document Intelligence (Read model). Finale work; check Azure's current docs first.</summary>
public class AzureDocIntelligenceOcr : IOcrProvider
{
    public Task<string> ReadTextAsync(Stream image, CancellationToken ct) =>
        throw new NotImplementedException("Azure Document Intelligence OCR is not implemented yet.");
}
