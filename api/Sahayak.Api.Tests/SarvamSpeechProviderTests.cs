using System.Net;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Sahayak.Api.Providers;
using Sahayak.Api.Services;

namespace Sahayak.Api.Tests;

public class SarvamTests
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

    private static readonly ProviderOptions Options = new()
    {
        SarvamApiKey = "test-key",
        SarvamTtsSpeakers = new Dictionary<string, string> { ["GU"] = "pooja_gu_conversational", ["HI"] = "ishita_hi_numbers", ["MR"] = "ritu_mr_insurance" },
        SarvamTtsSpeaker = "pooja_gu_conversational",
    };

    static SarvamTests() => SarvamClient.RateLimitRetryDelay = TimeSpan.FromMilliseconds(10);

    private static HttpResponseMessage Json(HttpStatusCode code, string json) =>
        new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static SarvamClient Client(StubHandler h) => new(new Factory(h), NullLogger<SarvamClient>.Instance);
    private static SarvamSpeechProvider Speech(StubHandler h, IMemoryCache? cache = null) =>
        new(Client(h), Options, cache ?? new MemoryCache(new MemoryCacheOptions { SizeLimit = 300 }));
    private static SarvamLlm Llm(StubHandler h) => new(Client(h), Options);

    private static string Wav() => Convert.ToBase64String(Encoding.ASCII.GetBytes("RIFF....WAVE"));

    // ---------------------------------------------------------------- STT

    [Fact]
    public async Task Stt_uses_model_and_mode_from_env_and_auto_detects()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, """{"transcript":" मुझे पता बदलना है ","language_code":"hi-IN","language_probability":0.93}"""));
        var r = await Speech(h).TranscribeAsync(new MemoryStream([1, 2, 3]), "gu-IN", CancellationToken.None, "audio/webm;codecs=opus");

        Assert.Equal(("मुझे पता बदलना है", "hi-IN", 0.93), (r.Text, r.Language, r.Confidence));
        var (req, body) = h.Seen.Single();
        Assert.Equal("/speech-to-text", req.RequestUri!.AbsolutePath);
        Assert.Equal("test-key", req.Headers.GetValues("api-subscription-key").Single());
        Assert.Contains("name=\"model\"\r\n\r\nsaaras:v4", body);
        Assert.Contains("name=\"mode\"\r\n\r\ncodemix", body);
        Assert.Contains("name=\"language_code\"\r\n\r\nunknown", body);
        Assert.Contains("name=\"file\"; filename=\"audio.webm\"", body);
    }

    [Fact]
    public async Task Stt_sends_the_bare_audio_type_sarvam_accepts()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, """{"transcript":"x","language_code":"hi-IN"}"""));
        await Speech(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None, "audio/wav");
        await Speech(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None, "audio/webm; codecs=opus");
        Assert.Contains("Content-Type: audio/wav", h.Seen[0].Body);
        Assert.Contains("filename=\"audio.wav\"", h.Seen[0].Body);
        Assert.Contains("Content-Type: audio/webm\r\n", h.Seen[1].Body);   // no "; codecs=opus"
        Assert.DoesNotContain("codecs", h.Seen[1].Body);
    }

    [Fact]
    public async Task Stt_without_detection_sends_the_kiosk_language()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, """{"transcript":"ચાર આઠ","language_code":"gu-IN"}"""));
        await Speech(h).TranscribeAsync(new MemoryStream([1]), "gu-IN", CancellationToken.None, detectLanguage: false);
        Assert.Contains("name=\"language_code\"\r\n\r\ngu-IN", h.Seen.Single().Body);
    }

    // ---------------------------------------------------------------- TTS

    [Theory]
    [InlineData("gu-IN", "pooja_gu_conversational")]
    [InlineData("hi-IN", "ishita_hi_numbers")]
    [InlineData("mr-IN", "ritu_mr_insurance")]
    [InlineData("en-IN", "pooja_gu_conversational")]   // no _EN speaker → fallback
    public async Task Tts_picks_the_speaker_per_language(string language, string speaker)
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, $$"""{"audios":["{{Wav()}}"]}"""));
        await Speech(h).SynthesizeAsync("नमस्ते", language, CancellationToken.None);
        var body = h.Seen.Single().Body;
        Assert.Contains($"\"speaker\":\"{speaker}\"", body);
        Assert.Contains($"\"language_code\":\"{language}\"", body);
        Assert.Contains("\"model\":\"bulbul:v4-flash\"", body);
        Assert.Contains("\"speech_sample_rate\":22050", body);
    }

    [Fact]
    public async Task Tts_repeats_come_from_the_cache()
    {
        var h = new StubHandler(_ => Json(HttpStatusCode.OK, $$"""{"audios":["{{Wav()}}"]}"""));
        var speech = Speech(h);
        var a = await speech.SynthesizeAsync("OTP बोलिए", "hi-IN", CancellationToken.None);
        var b = await speech.SynthesizeAsync("OTP बोलिए", "hi-IN", CancellationToken.None);
        await speech.SynthesizeAsync("OTP बोलिए", "mr-IN", CancellationToken.None);   // other language → new call
        Assert.Equal(a, b);
        Assert.Equal(2, h.Seen.Count);
    }

    // ---------------------------------------------------------------- errors

    [Fact]
    public async Task A_429_is_retried_once_then_succeeds()
    {
        var h = new StubHandler(
            _ => Json(HttpStatusCode.TooManyRequests, """{"error":{"code":"rate_limit_exceeded_error"}}"""),
            _ => Json(HttpStatusCode.OK, """{"transcript":"ok","language_code":"en-IN"}"""));
        Assert.Equal("ok", (await Speech(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None)).Text);
        Assert.Equal(2, h.Seen.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "rate_limit_exceeded_error", LiveErrors.Quota, 2)]   // retried once, then quota
    [InlineData(HttpStatusCode.PaymentRequired, "insufficient_quota_error", LiveErrors.Quota, 1)]
    [InlineData(HttpStatusCode.Forbidden, "invalid_api_key_error", LiveErrors.Auth, 1)]
    [InlineData(HttpStatusCode.InternalServerError, "internal_server_error", LiveErrors.ProviderUnavailable, 1)]
    [InlineData(HttpStatusCode.ServiceUnavailable, "internal_server_error", LiveErrors.ProviderUnavailable, 1)]
    [InlineData(HttpStatusCode.BadRequest, "invalid_request_error", LiveErrors.BadRequest, 1)]
    public async Task Errors_become_typed_codes(HttpStatusCode status, string upstream, string code, int calls)
    {
        var h = new StubHandler(_ => Json(status, "{\"error\":{\"code\":\"" + upstream + "\",\"message\":\"x\"}}"));
        var e = await Assert.ThrowsAsync<LiveProviderException>(() => Speech(h).SynthesizeAsync("x", "hi-IN", CancellationToken.None));
        Assert.Equal(code, e.Code);
        Assert.Equal(calls, h.Seen.Count);
    }

    [Fact]
    public async Task Network_failure_is_typed_and_not_retried()
    {
        var h = new StubHandler(_ => throw new HttpRequestException("no route"));
        var e = await Assert.ThrowsAsync<LiveProviderException>(() => Speech(h).TranscribeAsync(new MemoryStream([1]), null, CancellationToken.None));
        Assert.Equal(LiveErrors.Network, e.Code);
        Assert.Single(h.Seen);
    }

    // ---------------------------------------------------------------- LLM

    private static HttpResponseMessage Chat(string content) =>
        Json(HttpStatusCode.OK, System.Text.Json.JsonSerializer.Serialize(new { choices = new[] { new { message = new { role = "assistant", content } } } }));

    [Fact]
    public async Task Intent_returns_one_allowed_value_with_json_mode_and_both_auth_headers()
    {
        var h = new StubHandler(_ => Chat("{\"intent\": \"address_change\"}"));
        var intent = await Llm(h).IntentAsync("greeting", "mera pata 1234 5678 9012 badalna", ["address_change", "status"], CancellationToken.None);

        Assert.Equal("address_change", intent);
        var (req, body) = h.Seen.Single();
        Assert.Equal("/v1/chat/completions", req.RequestUri!.AbsolutePath);
        Assert.Equal("Bearer", req.Headers.Authorization!.Scheme);
        Assert.True(req.Headers.Contains("api-subscription-key"));
        Assert.Contains("\"model\":\"sarvam-105b-conversations\"", body);
        Assert.Contains("\"type\":\"json_object\"", body);
        Assert.Contains("\"temperature\":0.1", body);
        Assert.DoesNotContain("1234 5678 9012", body);            // masked before it leaves the server
        Assert.Contains("XXXX XXXX 9012", body);
    }

    [Theory]
    [InlineData("{\"intent\": \"delete_everything\"}")]          // not in the allowed list
    [InlineData("I think it is address change")]                  // not JSON
    [InlineData("{\"intent\": \"none\"}")]
    public async Task Intent_is_none_unless_the_model_returns_an_allowed_value(string content)
    {
        var h = new StubHandler(_ => Chat(content));
        Assert.Equal(SarvamLlm.None, await Llm(h).IntentAsync("payment", "hmm", ["cash", "upi", "later"], CancellationToken.None));
    }

    [Fact]
    public async Task Ocr_fields_come_back_as_json_with_a_checked_pincode()
    {
        var h = new StubHandler(_ => Chat("```json\n{\"name\":\"Ramesh Kumar\",\"address\":\"Plot 14, Udhna, Surat, Gujarat 394210\",\"pincode\":\"394210\"}\n```"));
        var f = await Llm(h).ExtractOcrFieldsAsync("Consumer name: Ramesh Kumar ...", CancellationToken.None);
        Assert.Equal(("Ramesh Kumar", "394210"), (f.Name, f.Pincode));
    }

    // ---------------------------------------------------------------- privacy

    [Theory]
    [InlineData("uid 999911111234 ok", "uid XXXX XXXX 1234 ok")]
    [InlineData("1234 5678 9012", "XXXX XXXX 9012")]
    [InlineData("1234-5678-9012", "XXXX XXXX 9012")]
    [InlineData("१२३४ ५६७८ ९०१२", "XXXX XXXX 9012")]
    [InlineData("phone 9999907890", "phone 9999907890")]       // 10 digits: not an Aadhaar
    public void Aadhaar_numbers_are_masked(string input, string expected) => Assert.Equal(expected, Privacy.MaskAadhaar(input));
}

public class SarvamSwitchTests
{
    private sealed class NoServices : IServiceProvider { public object? GetService(Type serviceType) => null; }
    private static ProviderFactory Factory(ProviderOptions o) => new(o, new NoServices());

    [Fact]
    public void Key_set_and_enabled_uses_sarvam()
    {
        var f = Factory(new ProviderOptions { Mode = Modes.Live, SarvamApiKey = "k" });
        Assert.Equal(Engines.Sarvam, f.SpeechEngine);
        Assert.True(f.LlmAvailable);
    }

    [Fact]
    public void Switched_off_with_a_key_is_mock_mode_for_everything()
    {
        var f = Factory(new ProviderOptions { Mode = Modes.Live, SarvamApiKey = "k", SarvamEnabled = false });
        Assert.Equal(Engines.WebSpeech, f.SpeechEngine);
        Assert.False(f.LlmAvailable);
        Assert.Null(f.LiveSpeech);
    }

    [Theory]
    [InlineData("false", false)]
    [InlineData("FALSE", false)]
    [InlineData("true", true)]
    [InlineData("", true)]
    [InlineData(null, true)]
    public void Only_an_explicit_false_switches_sarvam_off(string? value, bool enabled)
    {
        Assert.Equal(enabled, ProviderOptions.IsEnabled(value));
        Assert.Equal(enabled, new ProviderOptions { Mode = Modes.Live, SarvamApiKey = "k", SarvamEnabled = ProviderOptions.IsEnabled(value) }.SarvamActive);
    }
}

public class ModeTests
{
    private sealed class NoServices : IServiceProvider { public object? GetService(Type serviceType) => null; }
    private static ProviderOptions AllKeys(string mode) => new()
    {
        Mode = mode, SarvamApiKey = "k", AzureDiEndpoint = "https://di.test/", AzureDiKey = "k",
    };

    [Fact]
    public void Dev_mode_ignores_every_key()
    {
        var f = new ProviderFactory(AllKeys(Modes.Dev), new NoServices());
        Assert.Equal(Engines.WebSpeech, f.SpeechEngine);
        Assert.Equal(Engines.Tesseract, f.OcrEngine);
        Assert.False(f.LlmAvailable);
        Assert.Null(f.LiveSpeech);
        Assert.Null(f.LiveOcr);
    }

    [Fact]
    public void Live_mode_uses_the_keys()
    {
        var f = new ProviderFactory(AllKeys(Modes.Live), new NoServices());
        Assert.Equal(Engines.Sarvam, f.SpeechEngine);
        Assert.Equal(Engines.Azure, f.OcrEngine);
        Assert.True(f.LlmAvailable);
    }

    [Fact]
    public void Live_mode_without_keys_stays_on_the_mock_engines()
    {
        var f = new ProviderFactory(new ProviderOptions { Mode = Modes.Live }, new NoServices());
        Assert.Equal(Engines.WebSpeech, f.SpeechEngine);
        Assert.Equal(Engines.Tesseract, f.OcrEngine);
    }

    [Theory]
    [InlineData("live", "live")]
    [InlineData(" LIVE ", "live")]
    [InlineData("dev", "dev")]
    [InlineData("", "dev")]
    [InlineData(null, "dev")]
    [InlineData("production", "dev")]   // only the exact word "live" spends money
    public void Only_live_is_live(string? value, string mode) => Assert.Equal(mode, ProviderOptions.ParseMode(value));
}
