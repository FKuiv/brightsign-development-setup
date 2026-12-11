' Production BrightSign launcher for __PROJECT_NAME__
' Note: inspector_server is intentionally omitted in production to prevent
' Chromium memory leaks on 24/7 low-RAM players (e.g., LS5).

Sub Main()
    msgPort = CreateObject("roMessagePort")
    rect = CreateObject("roRectangle", 0, 0, __SCREEN_WIDTH__, __SCREEN_HEIGHT__)

    config = {
        url: "file:///sd:/index.html"
        brightsign_js_objects_enabled: true
        mouse_enabled: true
        scrollbar_enabled: false
    }

    htmlWidget = CreateObject("roHtmlWidget", rect, config)
    htmlWidget.SetPort(msgPort)
    htmlWidget.Show()

    while true
        msg = wait(0, msgPort)
        if type(msg) = "roHtmlWidgetEvent" then
            eventData = msg.GetData()
            if type(eventData) = "roAssociativeArray" and type(eventData.reason) = "roString" then
                print "roHtmlWidgetEvent reason = "; eventData.reason
                if eventData.reason = "load-error" then
                    print "load-error message = "; eventData.message
                end if
            end if
        end if
    end while
End Sub
