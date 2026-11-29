using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Sahayak.Api.Providers;

namespace Sahayak.Api.Tests;

public class SarvamSpeechProviderTests
{
    /// <summary>Records requests and answers from a script.</summary>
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
            var c = new HttpClient(handler, disposeHandler: false) { BaseAddress = new Uri("https://api.sarvam.test") };
            c.DefaultRequestHeaders.Add("api-subscription-key", "test-key");
            return c;
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode code, string json) =>
        new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static SarvamSpeechProvider Provider(StubHandler h) =>
        new(new Factory(h), new ProviderOptions(), NullLogger<SarvamSpeechProvider>.Instance);

    [Fact]
    public async Task Stt_sends_auto_detect_and_returns_the_detected_language()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, """{"request_id":"r1","transcript":" मुझे पता बदलना है ","language_code":"hi-IN","language_probability":0.93}"""));
        var r = await Provider(h).TranscribeAsync(new MemoryStream([1, 2, 3]), "gu-IN", CancellationToken.None, "audio/webm;codecs=opus");

        Assert.Equal("मुझे पता बदलना है", r.Text);
        Assert.Equal("hi-IN", r.Language);
        Assert.Equal(0.93, r.Confidence);
        var (req, body) = h.Seen.Single();
        Assert.Equal("/speech-to-text", req.RequestUri!.AbsolutePath);
        Assert.Equal("test-key", req.Headers.GetValues("api-subscription-key").Single());
        Assert.Contains("name=\"model\"\r\n\r\nsaaras:v4", body);
        Assert.Contains("name=\"language_code\"\r\n\r\nunknown", body);
        Assert.Contains("name=\"mode\"\r\n\r\ntranscribe", body);
        Assert.Contains("name=\"file\"; filename=\"audio.webm\"", body);
    }

    [Fact]
    public async Task Tts_decodes_the_base64_wav()
    {
        var wav = Encoding.ASCII.GetBytes("RIFF....WAVE");
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, $$"""{"request_id":"r2","audios":["{{Convert.ToBase64String(wav)}}"]}"""));
        var bytes = await Provider(h).SynthesizeAsync("नमस्ते", "hi-IN", CancellationToken.None);

        Assert.Equal(wav, bytes);
        var body = h.Seen.Single().Body;
        Assert.Contains("\"language_code\":\"hi-IN\"", body);
        Assert.Contains("\"model\":\"bulbul:v3\"", body);
        Assert.Contains("\"speaker\":\"shubh\"", body);
    }

    [Fact]
    public async Task A_5xx_is_retried_once()
    {
        var h = new StubHandler(
            _ => Json(HttpStatusCode.ServiceUnavailable, """{"error":{"code":"internal_server_error","message":"busy"}}"""),
            _ => Json(HttpStatusCode.OK, """{"transcript":"ok","language_code":"en-IN"}"""));
        var r = await Provider(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None);
        Assert.Equal("ok", r.Text);
        Assert.Equal(2, h.Seen.Count);
    }

    [Fact]
    public async Task A_bad_key_is_not_retried_and_keeps_the_code()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.Forbidden, """{"error":{"code":"invalid_api_key_error","message":"Invalid API key"}}"""));
        var e = await Assert.ThrowsAsync<SpeechProviderException>(() => Provider(h).SynthesizeAsync("hi", "hi-IN", CancellationToken.None));
        Assert.Equal(403, e.Status);
        Assert.Equal("invalid_api_key_error", e.Code);
        Assert.False(e.Transient);
        Assert.Single(h.Seen);
    }

    [Fact]
    public async Task Network_failure_twice_becomes_a_transient_error()
    {
        var h = new StubHandler(_ => throw new HttpRequestException("no route"));
        var e = await Assert.ThrowsAsync<SpeechProviderException>(() => Provider(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None));
        Assert.True(e.Transient);
        Assert.Equal("network", e.Code);
        Assert.Equal(2, h.Seen.Count);
    }
}
