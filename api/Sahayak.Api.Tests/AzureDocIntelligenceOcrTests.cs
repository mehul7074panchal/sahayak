using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Sahayak.Api.Providers;

namespace Sahayak.Api.Tests;

public class AzureDocIntelligenceOcrTests
{
    private sealed class StubHandler(params Func<HttpRequestMessage, HttpResponseMessage>[] answers) : HttpMessageHandler
    {
        public readonly List<(HttpRequestMessage Req, string Body)> Seen = [];
        private int next;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct);
            Seen.Add((request, body));
            return answers[Math.Min(next++, answers.Length - 1)](request);
        }
    }

    private sealed class Factory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name)
        {
            var c = new HttpClient(handler, disposeHandler: false) { BaseAddress = new Uri("https://di.test/") };
            c.DefaultRequestHeaders.Add("Ocp-Apim-Subscription-Key", "test-key");
            return c;
        }
    }

    static AzureDocIntelligenceOcrTests() => AzureDocIntelligenceOcr.DefaultPoll = TimeSpan.FromMilliseconds(5);

    private const string Op = "https://di.test/documentintelligence/documentModels/prebuilt-read/analyzeResults/abc?api-version=2024-11-30";

    private static HttpResponseMessage Accepted()
    {
        var r = new HttpResponseMessage(HttpStatusCode.Accepted);
        r.Headers.Add("Operation-Location", Op);
        r.Headers.Add("Retry-After", "0");
        return r;
    }

    private static HttpResponseMessage Json(HttpStatusCode code, string json) =>
        new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private const string Succeeded = """
        {"status":"succeeded","analyzeResult":{"content":"ignored","pages":[
          {"lines":[{"content":"Address: Plot 14, Shanti Nagar Society"},{"content":"Udhna, Surat"}]},
          {"lines":[{"content":"Gujarat 394210"}]}]}}
        """;

    private static AzureDocIntelligenceOcr Ocr(StubHandler h) => new(new Factory(h), NullLogger<AzureDocIntelligenceOcr>.Instance);

    [Fact]
    public async Task Reads_lines_in_order_after_polling()
    {
        var h = new StubHandler(_ => Accepted(), _ => Json(HttpStatusCode.OK, """{"status":"running"}"""), _ => Json(HttpStatusCode.OK, Succeeded));
        var text = await Ocr(h).ReadTextAsync(new MemoryStream([0xFF, 0xD8, 0xFF]), CancellationToken.None);

        Assert.Equal("Address: Plot 14, Shanti Nagar Society\nUdhna, Surat\nGujarat 394210", text);
        var (post, body) = h.Seen[0];
        Assert.Equal(HttpMethod.Post, post.Method);
        Assert.Equal("/documentintelligence/documentModels/prebuilt-read:analyze", post.RequestUri!.AbsolutePath);
        Assert.Contains("api-version=2024-11-30", post.RequestUri.Query);
        Assert.Equal("test-key", post.Headers.GetValues("Ocp-Apim-Subscription-Key").Single());
        Assert.Equal("{\"base64Source\":\"/9j/\"}", body);   // the image bytes, base64, nothing else
        Assert.Equal(Op, h.Seen[1].Req.RequestUri!.ToString());
        Assert.Equal(3, h.Seen.Count);
    }

    [Fact]
    public async Task Uses_top_level_content_when_there_are_no_lines()
    {
        var h = new StubHandler(_ => Accepted(), _ => Json(HttpStatusCode.OK, """{"status":"succeeded","analyzeResult":{"content":"Line one\nLine two"}}"""));
        Assert.Equal("Line one\nLine two", await Ocr(h).ReadTextAsync(new MemoryStream([1]), CancellationToken.None));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, LiveErrors.Auth, 1)]
    [InlineData(HttpStatusCode.Forbidden, LiveErrors.Auth, 1)]
    [InlineData(HttpStatusCode.TooManyRequests, LiveErrors.Quota, 2)]                     // retried once
    [InlineData(HttpStatusCode.InternalServerError, LiveErrors.ProviderUnavailable, 2)]   // retried once
    [InlineData(HttpStatusCode.BadRequest, LiveErrors.BadRequest, 1)]
    public async Task Errors_are_typed(HttpStatusCode status, string code, int calls)
    {
        var h = new StubHandler(_ => Json(status, """{"error":{"code":"Whatever","message":"x"}}"""));
        var e = await Assert.ThrowsAsync<LiveProviderException>(() => Ocr(h).ReadTextAsync(new MemoryStream([1]), CancellationToken.None));
        Assert.Equal(code, e.Code);
        Assert.Equal(calls, h.Seen.Count);
    }

    [Fact]
    public async Task A_failed_analysis_of_bad_content_is_bad_request()
    {
        var h = new StubHandler(_ => Accepted(), _ => Json(HttpStatusCode.OK, """{"status":"failed","error":{"code":"InvalidContent","message":"corrupt"}}"""));
        var e = await Assert.ThrowsAsync<LiveProviderException>(() => Ocr(h).ReadTextAsync(new MemoryStream([1]), CancellationToken.None));
        Assert.Equal(LiveErrors.BadRequest, e.Code);
    }

    [Fact]
    public async Task Network_failure_is_retried_once_then_typed()
    {
        var h = new StubHandler(_ => throw new HttpRequestException("no route"));
        var e = await Assert.ThrowsAsync<LiveProviderException>(() => Ocr(h).ReadTextAsync(new MemoryStream([1]), CancellationToken.None));
        Assert.Equal(LiveErrors.Network, e.Code);
        Assert.Equal(2, h.Seen.Count);
    }

    [Fact]
    public async Task Stops_at_the_total_timeout()
    {
        var old = AzureDocIntelligenceOcr.TotalTimeout;
        AzureDocIntelligenceOcr.TotalTimeout = TimeSpan.FromMilliseconds(200);
        try
        {
            var h = new StubHandler(_ => Accepted(), _ => Json(HttpStatusCode.OK, """{"status":"running"}"""));
            var e = await Assert.ThrowsAsync<LiveProviderException>(() => Ocr(h).ReadTextAsync(new MemoryStream([1]), CancellationToken.None));
            Assert.Equal(LiveErrors.ProviderUnavailable, e.Code);
        }
        finally { AzureDocIntelligenceOcr.TotalTimeout = old; }
    }
}
