' Development BrightSign launcher for __PROJECT_NAME__
' Run `pnpm brightsign:dev-autorun` to generate a copy with your LAN IP filled in,
' copy it to the SD card root as `autorun.brs`, and run `pnpm dev` on your machine.
' Remote Chrome DevTools will be available at http://<brightsign-ip>:2999

Sub Main()
    msgPort = CreateObject("roMessagePort")
    rect = CreateObject("roRectangle", 0, 0, __SCREEN_WIDTH__, __SCREEN_HEIGHT__)

    config = {
        url: "http://__DEV_HOST__:5173"
        inspector_server: {
            port: 2999
        }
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
