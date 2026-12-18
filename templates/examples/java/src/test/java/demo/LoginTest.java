package demo;

import static org.junit.jupiter.api.Assertions.assertFalse;

import org.junit.jupiter.api.Test;

class LoginTest {
    @Test
    void AC01_rifiutaPasswordVuota() {
        assertFalse(Login.login("anna", ""));
    }

    @Test
    void AC02_rifiutaPasswordErrata() {
        assertFalse(Login.login("anna", "sbagliata"));
    }
}
