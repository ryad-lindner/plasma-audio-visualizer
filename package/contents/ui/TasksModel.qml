import QtQuick
import org.kde.taskmanager as TaskManager

Item {
    id: root

    property var screenGeometry
    property bool activeExists: false
    property bool maximizedExists: false
    property bool fullScreenExists: false
    property bool visibleExists: false
    property bool widgetCovered: false
    // function returning the widget's global rect, or null to skip the coverage check
    property var widgetRect: null
    // lowercase app ids (or their last dot segment) of see-through windows that never cover the widget
    property list<string> ignoredApps: []
    property var abstractTasksModel: TaskManager.AbstractTasksModel
    property var isMaximized: abstractTasksModel.IsMaximized
    property var isActive: abstractTasksModel.IsActive
    property var isWindow: abstractTasksModel.IsWindow
    property var isFullScreen: abstractTasksModel.IsFullScreen
    property var isMinimized: abstractTasksModel.IsMinimized
    property bool filterByActive: false
    property bool filterByScreen: true
    property bool trackLastActive: false

    function getTopTask() {
        let highestTask = null;
        let maxStackingOrder = 0;
        for (var i = 0; i < tasksModel.count; i++) {
            const currentTask = tasksModel.index(i, 0);
            if (currentTask === undefined || !tasksModel.data(currentTask, isWindow))
                continue;

            const stakingOder = tasksModel.data(currentTask, abstractTasksModel.StackingOrder);
            if (stakingOder > maxStackingOrder) {
                maxStackingOrder = stakingOder;
                highestTask = currentTask;
            }
        }
        return highestTask;
    }

    function isIgnoredApp(appId) {
        const id = (appId || "").toLowerCase();
        return ignoredApps.some(e => id === e || id.endsWith("." + e));
    }

    function updateWindowsInfo() {
        let activeCount = 0;
        let visibleCount = 0;
        let maximizedCount = 0;
        let fullScreenCount = 0;
        let covered = false;
        const r = widgetRect ? widgetRect() : null;
        for (var i = 0; i < tasksModel.count; i++) {
            const currentTask = tasksModel.index(i, 0);
            if (currentTask === undefined || !tasksModel.data(currentTask, isWindow))
                continue;

            if (filterByActive && !tasksModel.data(currentTask, isActive))
                continue;

            visibleCount += 1;
            if (r && !covered && !isIgnoredApp(tasksModel.data(currentTask, abstractTasksModel.AppId))) {
                const g = tasksModel.data(currentTask, abstractTasksModel.Geometry);
                covered = g.x <= r.x && g.y <= r.y && g.x + g.width >= r.x + r.width && g.y + g.height >= r.y + r.height;
            }
            if (tasksModel.data(currentTask, isMaximized))
                maximizedCount += 1;

            if (tasksModel.data(currentTask, isFullScreen))
                fullScreenCount += 1;
        }

        let _activeExists = tasksModel.data(tasksModel.activeTask, isActive) || false;
        let _activeTask = null;
        let _maximizedExists = maximizedCount > 0;
        let _fullScreenExists = fullScreenCount > 0;
        let _visibleExists = visibleCount > 0;
        if (filterByActive && _activeExists) {
            _activeTask = tasksModel.activeTask;
        }

        if (filterByActive && !_activeTask && trackLastActive) {
            _activeTask = getTopTask();
            _activeExists = Boolean(_activeTask);
        }

        if (_activeTask) {
            _maximizedExists = tasksModel.data(_activeTask, isMaximized) || false;
            _fullScreenExists = tasksModel.data(_activeTask, isFullScreen) || false;
            _visibleExists = _activeExists;
        }

        activeExists = _activeExists;
        fullScreenExists = _fullScreenExists;
        maximizedExists = _maximizedExists;
        visibleExists = _visibleExists;
        widgetCovered = covered;
    }

    Connections {
        function onValueChanged() {
            if (!updateTimer.running)
                updateTimer.start();
        }

        target: plasmoid.configuration
    }

    TaskManager.VirtualDesktopInfo {
        id: virtualDesktopInfo
    }

    TaskManager.ActivityInfo {
        id: activityInfo

        readonly property string nullUuid: "00000000-0000-0000-0000-000000000000"
    }

    TaskManager.TasksModel {
        id: tasksModel

        sortMode: TaskManager.TasksModel.SortVirtualDesktop
        groupMode: TaskManager.TasksModel.GroupDisabled
        activity: activityInfo.currentActivity
        screenGeometry: root.screenGeometry
        filterByScreen: root.filterByScreen
        filterByActivity: true
        filterMinimized: true
        onDataChanged: {
            Qt.callLater(root.update);
        }
        onCountChanged: {
            Qt.callLater(root.update);
        }
        Component.onCompleted: {
            // Plasma 6.7 per-output virtual desktops
            // https://invent.kde.org/plasma/plasma-desktop/-/merge_requests/3427
            if (tasksModel.hasOwnProperty("filterByCurrentVirtualDesktop")) {
                tasksModel.filterByCurrentVirtualDesktop = true;
            } else {
                tasksModel.virtualDesktop = Qt.binding(function () {
                    return virtualDesktopInfo.currentDesktop;
                });
                tasksModel.filterByVirtualDesktop = true;
            }
        }
    }

    function update() {
        if (!updateTimer.running) {
            updateTimer.start();
        }
    }

    Timer {
        id: updateTimer
        interval: 5
        onTriggered: {
            root.updateWindowsInfo();
        }
    }
}
