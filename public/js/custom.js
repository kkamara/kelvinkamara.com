$(document).ready(function() {
    initDarkModeToggle();

    /* close modal modal */
    $(".close-success").click(function() {
        $(".success").toggle();
    });
    $(".close-error").click(function() {
        $(".error").toggle();
    });

    // set form values
    const $name = $("#name");
    const $email = $("#email");
    const $message = $("#message");
    const $contactForm = $("#contact-form");
    const $captchaField = $(".captcha-field");
    const $submit = $contactForm.find("#submit");
    let pendingContact = null;
    let contactBusy = false;
    let captchaNeedsReset = false;

    /* clear inputs on page load */
    $name.val("");
    $email.val("");
    $message.val("");

    function fieldHandler(maxLength = 50, noNumbers = false) {
        var value = $(this).val();
        var hasError = false;

        if (
            !value.length ||
            value.length < 3 ||
            value.length > maxLength ||
            (noNumbers && value.match(/\d+/g))
        ) {
            hasError = true;
        }

        if (hasError) {
            $(this).addClass("is-invalid");
            return;
        }

        if ($(this).hasClass("is-invalid")) {
            $(this).removeClass("is-invalid");
        }
    }

    function setCaptchaInvalid(isInvalid) {
        if (!$captchaField.length) {
            return;
        }

        if (isInvalid) {
            $captchaField.addClass("is-invalid");
            return;
        }

        $captchaField.removeClass("is-invalid");
    }

    $(document).on("change input", "input[name='cf-turnstile-response']", function() {
        if ($(this).val()) {
            setCaptchaInvalid(false);
        }
    });

    $name.on("input", function() {
        fieldHandler.call(this, undefined, true);
    });

    $email.on("input", function() {
        fieldHandler.call(this, 100);
    });

    $message.on("input", function() {
        var value = $(this).val();
        var hasError = false;

        if (value.length > 1000) {
            hasError = true;
        }

        if (hasError) {
            $(this).addClass("is-invalid");
            return;
        }

        if ($(this).hasClass("is-invalid")) {
            $(this).removeClass("is-invalid");
        }
    });

    $contactForm.on("submit", function(e) {
        e.preventDefault();

        if (contactBusy) return;

        if (
            $name.hasClass("is-invalid") ||
            $email.hasClass("is-invalid") ||
            $message.hasClass("is-invalid")
        )
            return;

        const data = {};
        data.name = $name.val();
        data.email = $email.val();
        if ($message.val().length) data.message = $message.val();
        contactBusy = true;
        $submit.prop("disabled", true);
        if ($captchaField.length) {
            if (!window.turnstile || "function" !== typeof window.turnstile.execute) {
                contactBusy = false;
                $submit.prop("disabled", false);
                setCaptchaInvalid(true);
                $(".error").toggle();
                return;
            }
            pendingContact = data;
            try {
                if (captchaNeedsReset) {
                    window.turnstile.reset(".captcha-widget");
                    captchaNeedsReset = false;
                }
                window.turnstile.execute(".captcha-widget");
            } catch (error) {
                pendingContact = null;
                contactBusy = false;
                $submit.prop("disabled", false);
                setCaptchaInvalid(true);
                console.error("Could not start CAPTCHA verification:", error);
                $(".error").toggle();
            }
            return;
        }

        sendContact(data);
    });

    $contactForm.on("contactCaptchaSolved", function(e, token) {
        if (!pendingContact || !token) return;
        const data = pendingContact;
        pendingContact = null;
        data["cf-turnstile-response"] = token;
        sendContact(data);
    });

    $contactForm.on("contactCaptchaFailed", function() {
        if (!pendingContact) return;
        pendingContact = null;
        contactBusy = false;
        captchaNeedsReset = true;
        $submit.prop("disabled", false);
        setCaptchaInvalid(true);
        $(".error").toggle();
    });

    function sendContact(data) {
        setCaptchaInvalid(false);

        // send ajax request
        $.ajaxSetup({
            url: "/api/contact",
            global: false,
            type: "POST",
            headers: {
                "X-CSRFToken": $("input[name=csrfmiddlewaretoken]").val()
            }
        });
        $.ajax({
            data
        })
            .done(function() {
                $name.val("");
                $email.val("");
                $message.val("");
                setCaptchaInvalid(false);
                $(".success").toggle();
            })
            .fail(function(xhr) {
                const errorMsg =
                    xhr && xhr.responseJSON && xhr.responseJSON.message
                        ? xhr.responseJSON.message.toLowerCase()
                        : "";
                const isCaptchaError = errorMsg.includes("captcha");

                if (isCaptchaError) {
                    setCaptchaInvalid(true);
                    return;
                }

                $(".error").toggle();
            })
            .always(function() {
                contactBusy = false;
                $submit.prop("disabled", false);
                if ($captchaField.length && window.turnstile && "function" === typeof window.turnstile.reset) {
                    window.turnstile.reset(".captcha-widget");
                }
            });
    }

    handleNavCurrentClass();
});

function initDarkModeToggle() {
    const storageKey = "kelvinkamara.theme";
    const themeToggle = $("#theme-toggle");
    const darkThemeStylesheetId = "dark-theme-stylesheet";

    if (!themeToggle.length) {
        return;
    }

    const darkThemeHref = themeToggle.data("darkThemeHref");

    function getStoredTheme() {
        try {
            return "dark" === window.localStorage.getItem(storageKey) ? "dark" : "light";
        } catch (error) {
            return "light";
        }
    }

    function attachDarkStylesheet() {
        if (!darkThemeHref || document.getElementById(darkThemeStylesheetId)) {
            return;
        }

        const stylesheet = document.createElement("link");
        stylesheet.id = darkThemeStylesheetId;
        stylesheet.rel = "stylesheet";
        stylesheet.href = darkThemeHref;
        document.head.appendChild(stylesheet);
    }

    function detachDarkStylesheet() {
        const stylesheet = document.getElementById(darkThemeStylesheetId);
        if (stylesheet) {
            stylesheet.remove();
        }
    }

    function updateToggleUi(theme) {
        const isDarkModeEnabled = "dark" === theme;
        themeToggle.attr("aria-pressed", isDarkModeEnabled ? "true" : "false");

        let themeToggleIcon = themeToggle.find("#theme-toggle-icon");
        if (!themeToggleIcon.length) {
            themeToggle.append('<i id="theme-toggle-icon" class="fas fa-toggle-off fa-3x"></i>');
            themeToggleIcon = themeToggle.find("#theme-toggle-icon");
        }

        const iconClass = isDarkModeEnabled
            ? "fas fa-toggle-on fa-3x"
            : "fas fa-toggle-off fa-3x";
        themeToggleIcon.attr("class", iconClass);
    }

    function applyTheme(theme) {
        if ("dark" === theme) {
            attachDarkStylesheet();
            document.documentElement.setAttribute("data-theme", "dark");
        } else {
            detachDarkStylesheet();
            document.documentElement.setAttribute("data-theme", "light");
        }

        updateToggleUi(theme);
    }

    function persistTheme(theme) {
        try {
            window.localStorage.setItem(storageKey, theme);
        } catch (error) {
            // Continue without persistence if browser storage is unavailable.
        }
    }

    applyTheme(getStoredTheme());

    themeToggle
        .off("click.themeToggle keydown.themeToggle")
        .on("click.themeToggle", function(event) {
            event.preventDefault();

            const nextTheme = "dark" === document.documentElement.getAttribute("data-theme")
                ? "light"
                : "dark";
            persistTheme(nextTheme);
            applyTheme(nextTheme);
        })
        .on("keydown.themeToggle", function(event) {
            if (event.key !== " " && event.key !== "Spacebar") {
                return;
            }

            event.preventDefault();
            themeToggle.trigger("click");
        });

    window.addEventListener("storage", function(event) {
        if (event.key !== storageKey) {
            return;
        }

        applyTheme("dark" === event.newValue ? "dark" : "light");
    });
}

// Handle setting `nav-current` class on nav links.
function handleNavCurrentClass() {
    const navHome = $(".nav-home");
    const navWork = $(".nav-work");
    const navRecommendations = $(".nav-recommendations");
    const navAwardHow = $(".nav-award-how");
    navHome.removeClass("nav-current");
    navWork.removeClass("nav-current");
    navRecommendations.removeClass("nav-current");
    navAwardHow.removeClass("nav-current");

    switch(window.location.hash) {
        case "":
        case "#home":
            navHome.addClass("nav-current");
            break;
        case "#work":
            navWork.addClass("nav-current");
            break;
        case "#recommendations":
            navRecommendations.addClass("nav-current");
            break;
        case "#award-how":
            navAwardHow.addClass("nav-current");
            break;
    }

    navHome.on("click", function() {
        navHome.addClass("nav-current");
        navWork.removeClass("nav-current");
        navRecommendations.removeClass("nav-current");
        navAwardHow.removeClass("nav-current");
    });

    navWork.on("click", function() {
        navWork.addClass("nav-current");
        navHome.removeClass("nav-current");
        navRecommendations.removeClass("nav-current");
        navAwardHow.removeClass("nav-current");
    });

    navRecommendations.on("click", function() {
        navRecommendations.addClass("nav-current");
        navHome.removeClass("nav-current");
        navWork.removeClass("nav-current");
        navAwardHow.removeClass("nav-current");
    });

    navAwardHow.on("click", function() {
        navAwardHow.addClass("nav-current");
        navHome.removeClass("nav-current");
        navWork.removeClass("nav-current");
        navRecommendations.removeClass("nav-current");
    });
}

// These callbacks are invoked by Cloudflare Turnstile from data-* attributes
// in the contact form template, so they are used even without JS call-sites.
// Note: Chrome's warning text mentions a preload resource. In this codebase we do
// not add a Turnstile preload tag directly; the preload is introduced by Turnstile.
function onContactCaptchaSolved(token) {
    $(".captcha-field").removeClass("is-invalid");
    $("#contact-form").trigger("contactCaptchaSolved", [token]);
}

function onContactCaptchaExpired() {
    $(".captcha-field").addClass("is-invalid");
    $("#contact-form").trigger("contactCaptchaFailed");
}

function onContactCaptchaError() {
    $(".captcha-field").addClass("is-invalid");
    $("#contact-form").trigger("contactCaptchaFailed");
}
