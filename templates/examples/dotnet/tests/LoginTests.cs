using Xunit;

public class LoginTests
{
    private static bool Login(string user, string password) => user == "anna" && password == "segreta";

    [Fact]
    public void AC01_RifiutaPasswordVuota() => Assert.False(Login("anna", ""));

    [Fact]
    public void AC02_RifiutaPasswordErrata() => Assert.False(Login("anna", "sbagliata"));
}
