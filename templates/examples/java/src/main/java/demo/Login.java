package demo;

public final class Login {
    private Login() {}

    public static boolean login(String user, String password) {
        return "anna".equals(user) && "segreta".equals(password);
    }
}
