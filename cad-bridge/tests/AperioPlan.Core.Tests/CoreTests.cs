using System;
using System.IO;
using System.Runtime.InteropServices;
using AperioPlan.Core;
using Xunit;

namespace AperioPlan.Core.Tests
{
    public class CoreTests
    {
        [Fact]
        public void Json_ParsesAndStringifiesValidValues()
        {
            var obj = Json.ParseObject("{\"name\":\"Rahmen\",\"rev\":2,\"ok\":true,\"items\":[1,2.5,null]}");
            Assert.Equal("Rahmen", obj.Str("name"));
            Assert.Equal(2, obj.Int("rev"));
            Assert.True(obj.Bool("ok"));
            Assert.Equal(3, obj.Arr("items").Count);
            Assert.Equal("null", Json.Stringify(double.NaN));
            Assert.Equal("null", Json.Stringify(double.PositiveInfinity));
        }

        [Theory]
        [InlineData("{\"a\":")]
        [InlineData("[1,2")]
        [InlineData("\"unterminated")]
        [InlineData("\"\\u12\"")]
        [InlineData("+5")]
        [InlineData("1.2.3")]
        public void Json_ThrowsFormatExceptionOnMalformedInput(string bad)
        {
            Assert.Throws<FormatException>(() => Json.Parse(bad));
        }

        [Fact]
        public void Json_RejectsExcessiveNestingDepth()
        {
            var deep = new string('[', 80) + new string(']', 80);
            Assert.Throws<FormatException>(() => Json.Parse(deep));
        }

        [Fact]
        public void Workspace_PreventsSiblingDirectoryTraversal()
        {
            var root = Path.Combine(Path.GetTempPath(), "aperio-ws-test");
            var ws = new Workspace(root);
            Assert.True(ws.Contains(Path.Combine(root, "0100", "teil.sldprt")));
            Assert.False(ws.Contains(root + "_evil" + Path.DirectorySeparatorChar + "secret.txt"));
            Assert.Throws<InvalidOperationException>(() => ws.LocalPath("../aperio-ws-test_evil/secret.txt"));
        }

        [Fact]
        public void BridgeSettings_DpapiRoundtripOnWindows()
        {
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return;
            var enc = BridgeSettings.Protect("ap_test_secret_123");
            Assert.StartsWith("dpapi:", enc);
            Assert.Equal("ap_test_secret_123", BridgeSettings.Unprotect(enc));
        }
    }
}
